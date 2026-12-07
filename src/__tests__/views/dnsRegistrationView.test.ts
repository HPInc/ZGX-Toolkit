/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

import { DnsRegistrationViewController } from '../../views/setup/dnsRegistration/dnsRegistrationViewController';
import { SetupSuccessViewController } from '../../views/setup/success/setupSuccessViewController';
import { DeviceManagerViewController } from '../../views/devices/manager/deviceManagerViewController';
import { Logger } from '../../utils/logger';
import { ITelemetryService, TelemetryEventType } from '../../types/telemetry';
import { ConnectionService } from '../../services/connectionService';
import { Device } from '../../types/devices';
import { jest } from '@jest/globals';
import { SSHHostVerificationError, SSH_HOST_VERIFICATION_GUIDANCE } from '../../utils/sshHostVerifier';
import { DNSServiceRegistration } from '../../services/dnsRegistrationService';
import * as sshConnection from '../../utils/sshConnection';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('DnsRegistrationViewController', () => {
    // Mock logger
    const mockLogger: Logger = {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        trace: jest.fn(),
        setLevel: jest.fn(),
        getLevel: jest.fn(),
        show: jest.fn()
    } as any;

    // Mock telemetry
    const mockTelemetry: ITelemetryService = {
        trackEvent: jest.fn(),
        trackError: jest.fn(),
        flush: jest.fn(),
        isEnabled: jest.fn().mockReturnValue(false),
        setEnabled: jest.fn(),
        dispose: jest.fn() as any
    } as any;

    // Mock connection service
    const mockConnectionService: jest.Mocked<ConnectionService> = {
        checkDNSServiceFileExists: jest.fn(),
        validatePasswordForDNS: jest.fn(),
        registerDNSServiceWithAvahi: jest.fn()
    } as any;

    // Mock device service
    const mockDeviceService = {
        updateDevice: jest.fn(),
        getDevice: jest.fn()
    } as any;

    const mockDevice: Device = {
        id: 'test-device-1',
        name: 'Test Device',
        host: '192.168.1.100',
        username: 'root',
        port: 22,
        isSetup: false,
        useKeyAuth: false,
        keySetup: {
            keyGenerated: false,
            keyCopied: false,
            connectionTested: false
        },
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z'
    };

    function createController() {
        return new DnsRegistrationViewController({
            logger: mockLogger as any,
            telemetry: mockTelemetry as any,
            connectionService: mockConnectionService,
            deviceService: mockDeviceService
        });
    }

    beforeEach(() => {
        jest.clearAllMocks();
        jest.useRealTimers(); // Reset to real timers by default
    });

    describe('viewId', () => {
        it('should return correct view ID', () => {
            expect(DnsRegistrationViewController.viewId()).toBe('setup/dnsRegistration');
        });
    });

    describe('render', () => {
        it('should throw error if no device provided', async () => {
            const controller = createController();
            await expect(controller.render()).rejects.toThrow('device required for DNS registration view');
            expect(mockLogger.error).toHaveBeenCalledWith('No device provided to mDNS registration view');
        });

        it('should render with device name and track telemetry', async () => {
            const controller = createController();

            const html = await controller.render({ device: mockDevice });

            expect(html).toContain('Test Device');
            expect(html).toContain('Enter your sudo password for <strong>root</strong>');
            expect(html).toContain('placeholder="Enter your password for root"');
            expect(html).toContain('DNS Service Registration');
            expect(mockTelemetry.trackEvent).toHaveBeenCalledWith({
                eventType: TelemetryEventType.View,
                action: 'navigate',
                properties: {
                    toView: 'setup.dnsRegistration'
                }
            });
        });

        it('should show the optional mDNS guidance and compact security note', async () => {
            const controller = createController();
            const html = await controller.render({ device: mockDevice });

            expect(html).toContain('Setting up a secure mDNS service discovery for <strong>Test Device</strong>');
            expect(html).toContain('Enable optional mDNS (multicast DNS) discovery to help Z Toolkit find your device if its IP address changes.');
            expect(html).toContain('You can skip this step and enable it later from Device Manager.');
            expect(html).toContain('Your password is sent securely to your device over an encrypted SSH connection. It is never stored or shared.');
        });

        it('should place Back, Skip, and Verify Password in one ordered action row inside the prompt card', async () => {
            const controller = createController();
            const html = await controller.render({ device: mockDevice });
            const sectionStart = html.indexOf('<div class="password-section hidden" id="password-section">');
            const statusStart = html.indexOf('<div class="status-container"', sectionStart);
            const prompt = html.slice(sectionStart, statusStart);
            const actionsStart = prompt.indexOf('<div class="actions">');
            const actions = prompt.slice(actionsStart);

            expect(sectionStart).toBeGreaterThanOrEqual(0);
            expect(actionsStart).toBeGreaterThanOrEqual(0);
            expect(prompt.indexOf('id="back-btn"')).toBeLessThan(prompt.indexOf('id="skip-btn"'));
            expect(prompt.indexOf('id="skip-btn"')).toBeLessThan(prompt.indexOf('id="password-submit-btn"'));
            expect(prompt.indexOf('id="password-submit-btn"')).toBeGreaterThan(prompt.indexOf('class="password-input-container"'));
            expect(actions).toContain('>Verify Password</button>');
            expect(html.indexOf('<div class="actions">', statusStart)).toBe(-1);
        });

        it('should render the prompt actions as a right-aligned single row with the primary action last', () => {
            const stylesheet = fs.readFileSync(path.resolve(process.cwd(), 'src/views/setup/dnsRegistration/dnsRegistration.css'), 'utf8');
            const actionsRule = stylesheet.match(/\.actions\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations ?? '';

            expect(actionsRule).toMatch(/display\s*:\s*flex/);
            expect(actionsRule).toMatch(/justify-content\s*:\s*flex-end/);
            expect(actionsRule).toMatch(/gap\s*:/);
        });

        it('should store setupType when provided', async () => {
            const controller = createController();

            await controller.render({ device: mockDevice, setupType: 'automatic' });

            // Internal state check through message handling
            expect(mockLogger.debug).toHaveBeenCalledWith('Rendering mDNS registration view', { device: 'Test Device' });
        });
    });

    describe('showPasswordPrompt', () => {
        it('should always show password prompt without checking file existence', async () => {
            const controller = createController();
            
            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockReturnValue(undefined);

            await controller.render({ device: mockDevice });

            // Wait for the scheduled password prompt
            await new Promise(resolve => setTimeout(resolve, 150));

            expect(mockConnectionService.checkDNSServiceFileExists).not.toHaveBeenCalled();
            expect(sendMessageSpy).toHaveBeenCalledWith({ type: 'showPasswordPrompt' });
        });
    });

    describe('handleMessage - validatePassword', () => {
        it('should validate password and start DNS registration on success', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'abc123'
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass123' });

            expect(mockConnectionService.validatePasswordForDNS).toHaveBeenCalledWith(mockDevice, 'testpass123');
            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult',
                valid: true
            });
            expect(mockConnectionService.registerDNSServiceWithAvahi).toHaveBeenCalledWith(mockDevice, 'testpass123');
            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'registrationComplete',
                success: true
            });

            // Wait for navigation timeout
            await new Promise(resolve => setTimeout(resolve, 1600));
            expect(navigateSpy).toHaveBeenCalledWith(
                SetupSuccessViewController.viewId(),
                { device: expect.objectContaining({ dnsInstanceName: expect.any(String) }) },
                'editor'
            );
        });

        it('should send error message on invalid password', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({
                valid: false,
                isConnectionError: false,
                error: 'Incorrect password. Please try again.'
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'wrongpass' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult',
                valid: false,
                error: 'Incorrect password. Please try again.'
            });
            expect(mockConnectionService.registerDNSServiceWithAvahi).not.toHaveBeenCalled();
        });

        it('should send connection error message when validation has connection error', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({
                valid: false,
                isConnectionError: true,
                error: 'SSH connection failed'
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult',
                valid: false,
                error: 'SSH connection failed'
            });
        });

        it('preserves host-key details and blocks further password submissions', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({
                valid: false, isConnectionError: true, hostVerificationFailed: true,
                error: 'Unknown host key (SHA256:test-fingerprint)'
            });
            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            await controller.render({ device: mockDevice });

            await controller.handleMessage({ type: 'validatePassword', password: 'secret' });
            await controller.handleMessage({ type: 'validatePassword', password: 'another-password' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult', valid: false, hostVerificationFailed: true,
                error: `${SSH_HOST_VERIFICATION_GUIDANCE}\n\nUnknown host key (SHA256:test-fingerprint)`
            });
            expect(mockConnectionService.validatePasswordForDNS).toHaveBeenCalledTimes(1);
            expect(mockConnectionService.registerDNSServiceWithAvahi).not.toHaveBeenCalled();
            await controller.handleMessage({ type: 'cancel' });
            expect(navigateSpy).toHaveBeenCalledWith(DeviceManagerViewController.viewId());
            controller.dispose();
        });

        it.each(['automatic', 'manual', 'migration'] as const)(
            'rejects Skip after a host-key failure during %s setup',
            async setupType => {
                const controller = createController();
                const device: Device = {
                    ...mockDevice,
                    isSetup: false,
                    useKeyAuth: false,
                    keySetup: { keyGenerated: false, keyCopied: false, connectionTested: false },
                    dnsRegistrationSkipped: false
                };
                mockConnectionService.validatePasswordForDNS.mockResolvedValue({
                    valid: false, isConnectionError: true, hostVerificationFailed: true, error: 'Untrusted host'
                });
                jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
                const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
                await controller.render({ device, setupType });

                await controller.handleMessage({ type: 'validatePassword', password: 'secret' });
                await controller.handleMessage({ type: 'skipDnsRegistration' });

                expect(mockDeviceService.updateDevice).not.toHaveBeenCalled();
                expect(device.dnsRegistrationSkipped).toBe(false);
                expect(device.isSetup).toBe(false);
                expect(device.useKeyAuth).toBe(false);
                expect(device.keySetup?.connectionTested).toBe(false);
                expect(navigateSpy).not.toHaveBeenCalled();
                await controller.handleMessage({ type: 'back' });
                expect(navigateSpy).toHaveBeenCalledTimes(1);
                await controller.handleMessage({ type: 'cancel' });
                expect(navigateSpy).toHaveBeenCalledWith(DeviceManagerViewController.viewId());
                controller.dispose();
            }
        );

        it('does not complete setup if a host-key failure occurs while Skip is being saved', async () => {
            const controller = createController();
            const device: Device = {
                ...mockDevice,
                isSetup: false,
                useKeyAuth: false,
                keySetup: { keyGenerated: false, keyCopied: false, connectionTested: false }
            };
            let finishUpdate!: () => void;
            const pendingUpdate = new Promise<void>(resolve => { finishUpdate = resolve; });
            mockDeviceService.updateDevice.mockImplementationOnce(() => pendingUpdate);
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({
                valid: false, isConnectionError: true, hostVerificationFailed: true, error: 'Untrusted host'
            });
            jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            await controller.render({ device, setupType: 'manual' });

            const skip = controller.handleMessage({ type: 'skipDnsRegistration' });
            await controller.handleMessage({ type: 'validatePassword', password: 'secret' });
            finishUpdate();
            await skip;

            expect(mockDeviceService.updateDevice).toHaveBeenCalledTimes(1);
            expect(device.isSetup).toBe(false);
            expect(device.keySetup?.connectionTested).toBe(false);
            expect(navigateSpy).not.toHaveBeenCalled();
            controller.dispose();
        });

        it('classifies thrown host trust errors without masking them as unexpected errors', async () => {
            const controller = createController();
            const error = new SSHHostVerificationError('Changed host key');
            mockConnectionService.validatePasswordForDNS.mockRejectedValue(error);
            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
            await controller.render({ device: mockDevice });

            await controller.handleMessage({ type: 'validatePassword', password: 'secret' });
            await controller.handleMessage({ type: 'skipDnsRegistration' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult', valid: false, hostVerificationFailed: true,
                error: `${SSH_HOST_VERIFICATION_GUIDANCE}\n\n${error.message}`
            });
            expect(mockConnectionService.registerDNSServiceWithAvahi).not.toHaveBeenCalled();
            expect(mockDeviceService.updateDevice).not.toHaveBeenCalled();
            controller.dispose();
        });

        it('should handle validation exception gracefully', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockRejectedValue(new Error('Network timeout'));

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(mockLogger.error).toHaveBeenCalledWith('Error during password validation', {
                error: 'Network timeout'
            });
            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'passwordValidationResult',
                valid: false,
                error: 'An unexpected error occurred. Please try again.'
            });
        });
    });

    describe('startDNSRegistration', () => {
        it('blocks setup when host verification fails during the second password check', async () => {
            const controller = createController();
            const device: Device = {
                ...mockDevice,
                isSetup: false,
                useKeyAuth: false,
                keySetup: { keyGenerated: false, keyCopied: false, connectionTested: false },
                dnsRegistrationSkipped: false
            };
            const registration = new DNSServiceRegistration();
            const error = new SSHHostVerificationError('Changed host key');
            const executeSpy = jest.spyOn(sshConnection, 'executeSSHCommand')
                .mockResolvedValueOnce({ success: true, exitCode: 0, stdout: '', stderr: '' })
                .mockResolvedValueOnce({ success: false, exitCode: -1, stdout: '', stderr: error.message, error });
            mockConnectionService.validatePasswordForDNS.mockImplementationOnce((device, password) => registration.validatePassword(device, password));
            mockConnectionService.registerDNSServiceWithAvahi.mockImplementationOnce((device, password) => registration.registerDNSService(device, password));
            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            try {
                await controller.render({ device, setupType: 'manual' });
                await controller.handleMessage({ type: 'validatePassword', password: 'synthetic-password' });
                await controller.handleMessage({ type: 'skipDnsRegistration' });
                await controller.handleMessage({ type: 'validatePassword', password: 'synthetic-retry' });

                expect(executeSpy).toHaveBeenCalledTimes(2);
                expect(mockDeviceService.updateDevice).not.toHaveBeenCalled();
                expect(device.dnsRegistrationSkipped).toBe(false);
                expect(device.isSetup).toBe(false);
                expect(navigateSpy).not.toHaveBeenCalled();
                expect(sendMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
                    type: 'registrationComplete', success: false, hostVerificationFailed: true,
                    error: expect.stringContaining('No password was sent over the failed connection.')
                }));
                expect(sendMessageSpy).toHaveBeenCalledWith(expect.objectContaining({
                    type: 'registrationComplete', error: expect.stringContaining(error.message)
                }));
            } finally {
                executeSpy.mockRestore();
                controller.dispose();
            }
        });

        it('should handle already registered service', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: true,
                errorType: 'none' as any
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(mockLogger.info).toHaveBeenCalledWith('mDNS hpzgx service registered successfully', { device: 'Test Device', identifier: undefined });
            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'registrationComplete',
                success: true
            });
        });

        it('should handle registration failure with invalid password', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: false,
                alreadyRegistered: false,
                errorType: 'invalid_password' as any,
                message: 'Invalid password'
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'registrationComplete',
                success: false,
                error: 'Invalid password. Please try again.',
                allowRetry: true
            });
        });

        it('should handle registration failure with other error', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: false,
                alreadyRegistered: false,
                errorType: 'service_file_creation_failed' as any,
                message: 'Failed to create service file'
            });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'registrationComplete',
                success: false,
                error: 'Failed to create service file'
            });
        });

        it('should handle registration exception', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockRejectedValue(new Error('SSH error'));

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            expect(mockLogger.error).toHaveBeenCalledWith('Exception during mDNS registration', {
                device: 'Test Device',
                error: 'SSH error'
            });
            expect(sendMessageSpy).toHaveBeenCalledWith({
                type: 'registrationComplete',
                success: false,
                error: 'SSH error'
            });
        });
    });

    describe('navigateToSuccess', () => {
        it('should update device properties and navigate with automatic setupType', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'xyz789'
            });

            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice, setupType: 'automatic' });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            // Wait for navigation timeout
            await new Promise(resolve => setTimeout(resolve, 1600));

            expect(navigateSpy).toHaveBeenCalledWith(
                SetupSuccessViewController.viewId(),
                {
                    device: expect.objectContaining({
                        isSetup: true,
                        useKeyAuth: true,
                        dnsInstanceName: expect.any(String),
                        keySetup: {
                            keyGenerated: true,
                            keyCopied: true,
                            connectionTested: true
                        }
                    })
                },
                'editor'
            );
        });

        it('should navigate with manual setupType', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'xyz789'
            });

            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice, setupType: 'manual' });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            // Wait for navigation timeout
            await new Promise(resolve => setTimeout(resolve, 1600));

            expect(navigateSpy).toHaveBeenCalledWith(
                SetupSuccessViewController.viewId(),
                {
                    device: expect.objectContaining({
                        isSetup: true,
                        useKeyAuth: true,
                        dnsInstanceName: expect.any(String)
                    }),
                    setupType: 'manual'
                },
                'editor'
            );
        });

        it('should return early if currentDevice is not set', async () => {
            const controller = createController();
            
            // Call navigateToSuccess directly without setting currentDevice
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            
            await (controller as any).navigateToSuccess();

            // Should return early without navigating
            expect(navigateSpy).not.toHaveBeenCalled();
        });

        it('should navigate to device manager for migration setupType', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'abc123'
            });

            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice, setupType: 'migration' });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            // Wait for navigation timeout
            await new Promise(resolve => setTimeout(resolve, 1600));

            expect(mockLogger.debug).toHaveBeenCalledWith('mDNS registration complete for existing device, returning to device manager');
            expect(navigateSpy).toHaveBeenCalledWith('devices/manager', {}, 'editor');
        });
    });

    describe('error handling', () => {
        it('should log error if no device available for message handling', async () => {
            const controller = createController();
            
            // Don't render, so currentDevice is undefined
            await controller.handleMessage({ type: 'validatePassword', password: 'test' });

            expect(mockLogger.error).toHaveBeenCalledWith('No device available for message handling');
        });

        it('returns to device type selection when arriving from that step', async () => {
            const controller = createController();
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            await controller.render({ device: mockDevice, setupType: 'manual', fromDeviceType: true });
            await controller.handleMessage({ type: 'back' });
            expect(navigateSpy).toHaveBeenCalledWith('setup/detectDeviceType', { device: mockDevice, setupType: 'manual' }, 'editor');
            controller.dispose();
        });

        it.each([
            { setupType: 'migration', fromDeviceType: false, target: 'devices/manager' },
            { setupType: 'migration', fromDeviceType: true, target: 'devices/manager' },
            { setupType: 'manual', fromDeviceType: false, target: 'setup/manual' },
            { setupType: 'automatic', fromDeviceType: false, target: 'setup/detectDeviceType' },
            { setupType: undefined, fromDeviceType: undefined, target: 'setup/detectDeviceType' }
        ] as const)('navigates back to $target for $setupType setup (fromDeviceType: $fromDeviceType)', async ({ setupType, fromDeviceType, target }) => {
            const controller = createController();
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice, setupType, fromDeviceType });
            await controller.handleMessage({ type: 'back' });

            expect(navigateSpy).toHaveBeenCalledTimes(1);
            expect(navigateSpy).toHaveBeenCalledWith(target, { device: mockDevice, setupType }, 'editor');
            controller.dispose();
        });

        it('completes setup without registering mDNS when skipped', async () => {
            const controller = createController();
            const device = { ...mockDevice, dnsInstanceName: undefined };
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            await controller.render({ device, setupType: 'manual' });
            await controller.handleMessage({ type: 'skipDnsRegistration' });
            expect(mockConnectionService.registerDNSServiceWithAvahi).not.toHaveBeenCalled();
            expect(mockDeviceService.updateDevice).toHaveBeenCalledWith(device.id, { dnsRegistrationSkipped: true });
            expect(device.dnsRegistrationSkipped).toBe(true);
            expect(mockDeviceService.updateDevice).toHaveBeenCalledWith(device.id, expect.objectContaining({ isSetup: true, useKeyAuth: true }));
            expect(navigateSpy).toHaveBeenCalledWith(SetupSuccessViewController.viewId(), { device, setupType: 'manual' }, 'editor');
            controller.dispose();
        });

        it('returns to the device manager when an existing device skips registration', async () => {
            const controller = createController();
            const navigateSpy = jest.spyOn(controller as any, 'navigateTo').mockResolvedValue(undefined);
            const device = { ...mockDevice };
            await controller.render({ device, setupType: 'migration' });
            await controller.handleMessage({ type: 'skipDnsRegistration' });
            expect(mockDeviceService.updateDevice).toHaveBeenCalledWith(device.id, { dnsRegistrationSkipped: true });
            expect(navigateSpy).toHaveBeenCalledWith(DeviceManagerViewController.viewId(), {}, 'editor');
            controller.dispose();
        });

        it('clears the skip decision after a later successful registration', async () => {
            const controller = createController();
            const device = { ...mockDevice, dnsRegistrationSkipped: true };
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true, alreadyRegistered: false, deviceIdentifier: 'abc123'
            });
            await controller.render({ device, setupType: 'migration' });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });
            expect(mockDeviceService.updateDevice).toHaveBeenCalledWith(device.id, {
                dnsInstanceName: 'abc123', dnsRegistrationSkipped: false
            });
            expect(device.dnsRegistrationSkipped).toBe(false);
            controller.dispose();
        });
    });

    describe('disposal handling in render', () => {
        it('should return early from timeout if controller is disposed', async () => {
            jest.useFakeTimers();
            const controller = createController();
            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });
            
            // Set isDisposed after render but before timeout fires
            (controller as any).isDisposed = true;

            // Advance timers to trigger the timeout callback
            jest.advanceTimersByTime(100);

            // showPasswordPrompt should not send message because isDisposed was true
            expect(sendMessageSpy).not.toHaveBeenCalled();

            jest.useRealTimers();
        });

        it('should log error and fallback to password prompt when showPasswordPrompt throws Error', async () => {
            const controller = createController();
            jest.spyOn(controller as any, 'showPasswordPrompt').mockImplementation(() => { throw new Error('Connection failed'); });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });

            // Wait for timeout to execute
            await new Promise(resolve => setTimeout(resolve, 150));

            expect(mockLogger.error).toHaveBeenCalledWith('Error showing password prompt', {
                device: 'Test Device',
                error: 'Connection failed'
            });
            expect(sendMessageSpy).toHaveBeenCalledWith({ type: 'showPasswordPrompt' });
        });

        it('should handle non-Error exceptions in showPasswordPrompt', async () => {
            const controller = createController();
            jest.spyOn(controller as any, 'showPasswordPrompt').mockImplementation(() => { throw 'String error'; });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });

            // Wait for timeout to execute
            await new Promise(resolve => setTimeout(resolve, 150));

            expect(mockLogger.error).toHaveBeenCalledWith('Error showing password prompt', {
                device: 'Test Device',
                error: 'String error'
            });
            expect(sendMessageSpy).toHaveBeenCalledWith({ type: 'showPasswordPrompt' });
        });

        it('should handle Buffer exceptions in showPasswordPrompt', async () => {
            const controller = createController();
            jest.spyOn(controller as any, 'showPasswordPrompt').mockImplementation(() => { throw Buffer.from('buffer error'); });

            const sendMessageSpy = jest.spyOn(controller as any, 'sendMessageToWebview').mockResolvedValue(undefined);

            await controller.render({ device: mockDevice });

            // Wait for timeout to execute
            await new Promise(resolve => setTimeout(resolve, 150));

            expect(mockLogger.error).toHaveBeenCalledWith('Error showing password prompt', {
                device: 'Test Device',
                error: expect.any(String)
            });
            expect(sendMessageSpy).toHaveBeenCalledWith({ type: 'showPasswordPrompt' });
        });
    });

    describe('dispose', () => {
        it('should set isDisposed flag to true', () => {
            const controller = createController();
            
            expect((controller as any).isDisposed).toBe(false);
            
            controller.dispose();
            
            expect((controller as any).isDisposed).toBe(true);
        });

        it('should clear checkTimeoutHandle if it exists', async () => {
            const controller = createController();

            // Render to create the timeout
            await controller.render({ device: mockDevice });

            // Verify timeout handle exists
            expect((controller as any).checkTimeoutHandle).toBeDefined();

            // Dispose
            controller.dispose();

            // Verify timeout handle is cleared
            expect((controller as any).checkTimeoutHandle).toBeUndefined();
        });

        it('should not error if checkTimeoutHandle is undefined', () => {
            const controller = createController();
            
            // checkTimeoutHandle is undefined before render
            expect((controller as any).checkTimeoutHandle).toBeUndefined();

            // Should not throw
            expect(() => controller.dispose()).not.toThrow();
        });

        it('should clear navigationTimeoutHandle if it exists', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'abc123'
            });

            // Render and trigger registration to create navigation timeout
            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });

            // Wait for registration to complete and navigation timeout to be created
            await new Promise(resolve => setTimeout(resolve, 100));

            // Verify navigation timeout handle exists
            expect((controller as any).navigationTimeoutHandle).toBeDefined();

            // Dispose
            controller.dispose();

            // Verify navigation timeout handle is cleared
            expect((controller as any).navigationTimeoutHandle).toBeUndefined();
        });

        it('should not error if navigationTimeoutHandle is undefined', () => {
            const controller = createController();
            
            // navigationTimeoutHandle is undefined before navigation
            expect((controller as any).navigationTimeoutHandle).toBeUndefined();

            // Should not throw
            expect(() => controller.dispose()).not.toThrow();
        });

        it('should clear both timeout handles when both exist', async () => {
            const controller = createController();
            mockConnectionService.validatePasswordForDNS.mockResolvedValue({ valid: true, isConnectionError: false });
            mockConnectionService.registerDNSServiceWithAvahi.mockResolvedValue({
                success: true,
                alreadyRegistered: false,
                errorType: 'none' as any,
                deviceIdentifier: 'abc123'
            });

            await controller.render({ device: mockDevice });
            await controller.handleMessage({ type: 'validatePassword', password: 'testpass' });
            await new Promise(resolve => setTimeout(resolve, 100));

            // Both handles should exist
            expect((controller as any).checkTimeoutHandle).toBeDefined();
            expect((controller as any).navigationTimeoutHandle).toBeDefined();

            controller.dispose();

            // Both should be cleared
            expect((controller as any).checkTimeoutHandle).toBeUndefined();
            expect((controller as any).navigationTimeoutHandle).toBeUndefined();
            expect((controller as any).isDisposed).toBe(true);
        });
    });
});
