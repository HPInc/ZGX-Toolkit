/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

import { BaseViewController } from '../../baseViewController';
import { SETUP_VIEW_IDS } from '../setupViewIds';
import { Logger } from '../../../utils/logger';
import { ITelemetryService, TelemetryEventType } from '../../../types/telemetry';
import { Device } from '../../../types/devices';
import { Message } from '../../../types/messages';
import { ConnectionService } from '../../../services/connectionService';
import { DeviceService } from '../../../services/deviceService';
import { DnsServiceRegistrationResult } from '../../../services/dnsRegistrationService';
import { SetupSuccessViewController } from '../success/setupSuccessViewController';
import { DeviceManagerViewController } from '../../devices/manager/deviceManagerViewController';
import { SSHHostVerificationError, SSH_HOST_VERIFICATION_GUIDANCE } from '../../../utils/sshHostVerifier';

/**
 * DNS registration view - handles DNS service registration with password prompt
 */
export class DnsRegistrationViewController extends BaseViewController {
    private readonly connectionService: ConnectionService;
    private readonly deviceService: DeviceService;
    private currentDevice?: Device;
    private setupType?: 'automatic' | 'manual' | 'migration';
    private fromDeviceType = false;
    private checkTimeoutHandle?: NodeJS.Timeout;
    private navigationTimeoutHandle?: NodeJS.Timeout;
    private isDisposed = false;
    private hostVerificationFailed = false;

    public static viewId(): string {
        return SETUP_VIEW_IDS.dnsRegistration;
    }

    constructor(
        deps: {
            logger: Logger;
            telemetry: ITelemetryService;
            connectionService: ConnectionService;
            deviceService: DeviceService;
        }
    ) {
        super(deps.logger, deps.telemetry);
        this.connectionService = deps.connectionService;
        this.deviceService = deps.deviceService;
        this.template = this.loadTemplate('setup/dnsRegistration/dnsRegistration.html');
        this.styles = this.loadTemplate('setup/dnsRegistration/dnsRegistration.css');
        this.clientScript = this.loadTemplate('setup/dnsRegistration/dnsRegistration.js');
    }

    async render(params?: { device: Device; setupType?: 'automatic' | 'manual' | 'migration'; fromDeviceType?: boolean }, nonce?: string): Promise<string> {
        this.logger.debug('Rendering mDNS registration view', { device: params?.device?.name });

        if (!params?.device) {
            this.logger.error('No device provided to mDNS registration view');
            throw new Error('device required for DNS registration view');
        }

        // Store device and setup type for message handling
        this.currentDevice = params.device;
        this.setupType = params.setupType;
        this.fromDeviceType = params.fromDeviceType ?? false;
        this.hostVerificationFailed = false;

        const html = this.renderTemplate(this.template, {
            deviceName: params.device.name,
            username: params.device.username
        });

        // Show password prompt for DNS registration
        this.checkTimeoutHandle = setTimeout(() => {
            if (this.isDisposed) {
                return;
            }
            try {
                this.showPasswordPrompt();
            } catch (error) {
                if (this.isDisposed) {
                    return;
                }
                this.logger.error('Error showing password prompt', {
                    device: this.currentDevice?.name,
                    error: error instanceof Error ? error.message : String(error)
                });
                // Fallback to showing password prompt on error
                this.sendMessageToWebview({ type: 'showPasswordPrompt' });
            }
        }, 100);

        this.telemetry.trackEvent({
            eventType: TelemetryEventType.View,
            action: 'navigate',
            properties: {
                toView: 'setup.dnsRegistration'
            }
        });

        return this.wrapHtml(html, nonce);
    }

    /**
     * Show password prompt for DNS registration
     */
    private showPasswordPrompt(): void {
        if (!this.currentDevice) {
            return;
        }

        this.logger.info('Prompting for password for mDNS registration', { device: this.currentDevice.name });

        // Always show password prompt to proceed with registration
        this.sendMessageToWebview({
            type: 'showPasswordPrompt'
        });
    }

    async handleMessage(message: Message): Promise<void> {
        await super.handleMessage(message);

        this.logger.trace('DNS registration view handling message', { type: message.type });

        if (!this.currentDevice) {
            this.logger.error('No device available for message handling');
            return;
        }

        if (message.type === 'validatePassword') {
            await this.handlePasswordValidation(message.password);
        } else if (message.type === 'cancel') {
            await this.navigateTo(DeviceManagerViewController.viewId());
        } else if (message.type === 'back') {
            await this.navigateBack(this.currentDevice);
        } else if (message.type === 'skipDnsRegistration') {
            if (this.hostVerificationFailed) {
                this.logger.warn('Cannot skip mDNS registration after SSH host-key verification failure');
                return;
            }
            await this.deviceService.updateDevice(this.currentDevice.id, { dnsRegistrationSkipped: true });
            this.currentDevice.dnsRegistrationSkipped = true;
            await this.navigateToSuccess();
        } else {
            this.logger.debug('Unhandled message type in mDNS registration', { type: message.type });
        }
    }

    private async navigateBack(device: Device): Promise<void> {
        let target: string;
        if (this.setupType === 'migration') {
            target = DeviceManagerViewController.viewId();
        } else if (this.hostVerificationFailed) {
            target = this.setupType === 'manual' ? SETUP_VIEW_IDS.manual : SETUP_VIEW_IDS.automatic;
        } else if (this.fromDeviceType || this.setupType !== 'manual') {
            target = SETUP_VIEW_IDS.detectDeviceType;
        } else {
            target = SETUP_VIEW_IDS.manual;
        }
        await this.navigateTo(target, { device, setupType: this.setupType }, 'editor');
    }

    /**
     * Handle password validation and DNS registration
     */
    private async handlePasswordValidation(password: string): Promise<void> {
        if (this.hostVerificationFailed) {
            return;
        }
        if (!this.currentDevice) {
            this.logger.error('No device available for password validation');
            return;
        }

        try {
            // Validate password first
            const validationResult = await this.connectionService.validatePasswordForDNS(
                this.currentDevice,
                password
            );

            if (!validationResult.valid) {
                this.logger.warn('Password validation failed', {
                    isConnectionError: validationResult.isConnectionError
                });

                if (validationResult.hostVerificationFailed) {
                    this.hostVerificationFailed = true;
                    this.sendMessageToWebview({
                        type: 'passwordValidationResult',
                        valid: false,
                        hostVerificationFailed: true,
                        error: `${SSH_HOST_VERIFICATION_GUIDANCE}\n\n${validationResult.error || 'SSH host-key verification failed.'}`
                    });
                    return;
                }
                
                // Determine error message - connection errors are more serious
                const errorMessage = validationResult.error || (validationResult.isConnectionError
                    ? 'Connection error. Please check your network and try again.'
                    : 'Incorrect password. Please try again.');
                
                this.sendMessageToWebview({
                    type: 'passwordValidationResult',
                    valid: false,
                    error: errorMessage
                });
                return;
            }

            // Password is valid
            // Notify webview that validation succeeded
            this.sendMessageToWebview({
                type: 'passwordValidationResult',
                valid: true
            });

            // Start DNS registration
            await this.startDNSRegistration(password);

        } catch (error) {
            this.logger.error('Error during password validation', {
                error: error instanceof Error ? error.message : String(error)
            });

            if (error instanceof SSHHostVerificationError) {
                this.hostVerificationFailed = true;
                this.sendMessageToWebview({
                    type: 'passwordValidationResult',
                    valid: false,
                    hostVerificationFailed: true,
                    error: `${SSH_HOST_VERIFICATION_GUIDANCE}\n\n${error.message}`
                });
                return;
            }

            this.sendMessageToWebview({
                type: 'passwordValidationResult',
                valid: false,
                error: 'An unexpected error occurred. Please try again.'
            });
        }
    }

    /**
     * Start DNS registration with validated password
     */
    private async startDNSRegistration(password: string): Promise<void> {
        if (!this.currentDevice) {
            return;
        }

        this.logger.info('Starting mDNS registration', { device: this.currentDevice.name });

        try {
            const registrationResult = await this.connectionService.registerDNSServiceWithAvahi(
                this.currentDevice,
                password
            );

            if (registrationResult.success) {
                await this.handleSuccessfulRegistration(registrationResult);
            } else {
                this.handleFailedRegistration(registrationResult);
            }
        } catch (error) {
            this.logger.error('Exception during mDNS registration', {
                device: this.currentDevice.name,
                error: error instanceof Error ? error.message : String(error)
            });

            this.sendMessageToWebview({
                type: 'registrationComplete',
                success: false,
                error: error instanceof Error ? error.message : 'Unexpected error during mDNS registration'
            });
        }
    }

    /**
     * Handle successful DNS registration
     */
    private async handleSuccessfulRegistration(registrationResult: DnsServiceRegistrationResult): Promise<void> {
        if (!this.currentDevice) {
            return;
        }

        this.logger.info('mDNS hpzgx service registered successfully', {
            device: this.currentDevice.name,
            identifier: registrationResult.deviceIdentifier
        });

        // Store the DNS instance name
        if (registrationResult.deviceIdentifier) {
            this.currentDevice.dnsInstanceName = registrationResult.deviceIdentifier;
        }

        // Persist changes to device store
        await this.deviceService.updateDevice(this.currentDevice.id, {
            dnsInstanceName: registrationResult.deviceIdentifier,
            dnsRegistrationSkipped: false
        });
        this.currentDevice.dnsRegistrationSkipped = false;

        // Notify webview of success
        this.sendMessageToWebview({
            type: 'registrationComplete',
            success: true
        });

        // Wait before navigating to success view
        this.navigationTimeoutHandle = setTimeout(async () => {
            if (!this.isDisposed) {
                await this.navigateToSuccess();
            }
        }, 1500);
    }

    /**
     * Handle failed DNS registration
     */
    private handleFailedRegistration(registrationResult: DnsServiceRegistrationResult): void {
        if (!this.currentDevice) {
            return;
        }

        this.logger.error('mDNS registration failed', {
            device: this.currentDevice.name,
            errorType: registrationResult.errorType,
            message: registrationResult.message
        });

        if (registrationResult.hostVerificationFailed) {
            this.hostVerificationFailed = true;
            this.sendMessageToWebview({
                type: 'registrationComplete',
                success: false,
                hostVerificationFailed: true,
                error: `Device identity could not be verified. No password was sent over the failed connection. Verify the device's SSH host-key fingerprint through a trusted channel before updating its known-hosts entry.\n\n${registrationResult.message || 'SSH host-key verification failed.'}`
            });
            return;
        }

        const isInvalidPassword = registrationResult.errorType === 'invalid_password';
        
        if (isInvalidPassword) {
            this.sendMessageToWebview({
                type: 'registrationComplete',
                success: false,
                error: 'Invalid password. Please try again.',
                allowRetry: true
            });
        } else {
            this.sendMessageToWebview({
                type: 'registrationComplete',
                success: false,
                error: registrationResult.message || 'DNS registration failed'
            });
        }
    }

    /**
     * Navigate to success view or device manager
     */
    private async navigateToSuccess(): Promise<void> {
        if (this.hostVerificationFailed) {
            this.logger.warn('Cannot complete setup after SSH host-key verification failure');
            return;
        }
        if (!this.currentDevice) {
            return;
        }

        // For migration, device is already setup - just navigate back to device manager
        if (this.setupType === 'migration') {
            this.logger.debug('mDNS registration complete for existing device, returning to device manager');
            const { DeviceManagerViewController } = await import('../../devices/manager/deviceManagerViewController.js');
            await this.navigateTo(DeviceManagerViewController.viewId(), {}, 'editor');
            return;
        }

        // For new setup, update device as setup complete and persist
        this.currentDevice.isSetup = true;
        this.currentDevice.useKeyAuth = true;
        this.currentDevice.keySetup = {
            keyGenerated: true,
            keyCopied: true,
            connectionTested: true
        };

        // Persist the setup completion
        await this.deviceService.updateDevice(this.currentDevice.id, {
            isSetup: true,
            useKeyAuth: true,
            keySetup: {
                keyGenerated: true,
                keyCopied: true,
                connectionTested: true
            }
        });

        if (this.setupType === 'manual') {
            await this.navigateTo(SetupSuccessViewController.viewId(), { 
                device: this.currentDevice, 
                setupType: 'manual' 
            }, 'editor');
        } else {
            await this.navigateTo(SetupSuccessViewController.viewId(), { 
                device: this.currentDevice 
            }, 'editor');
        }
    }

    /**
     * Dispose of resources and clear pending timeouts
     */
    public dispose(): void {
        this.isDisposed = true;
        
        if (this.checkTimeoutHandle) {
            clearTimeout(this.checkTimeoutHandle);
            this.checkTimeoutHandle = undefined;
        }
        
        if (this.navigationTimeoutHandle) {
            clearTimeout(this.navigationTimeoutHandle);
            this.navigationTimeoutHandle = undefined;
        }
    }
}
