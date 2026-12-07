/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

/**
 * Connection service for SSH operations with remote devices.
 * Handles SSH key generation, connectivity testing, and VS Code Remote-SSH integration.
 */

import * as vscode from 'vscode';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { ChildProcess, spawn, SpawnOptions } from 'node:child_process';
import { Device } from '../types/devices';
import { ActiveSessionEntry } from '../types/remoteSession';
import { logger } from '../utils/logger';
import { buildRemoteConnectAlias, buildRemoteConnectLabel } from '../utils/remoteConnectLabel';
import { REMOTE_SESSION_CONFIRMATION_TIMEOUT_MS, STALE_SESSION_THRESHOLD_MS } from '../constants/time';
import { DnsServiceRegistrationResult, dnsServiceRegistration } from './dnsRegistrationService';
import { remoteSessionRegistryService } from './remoteSessionRegistryService';
import { SSHHostVerificationError } from '../utils/sshHostVerifier';
import { validateDeviceConfig } from '../utils/deviceValidation';

type TrustedSshBinaryName = 'ssh' | 'ssh-keygen';
const SSH_PUBLIC_KEY_RECOVERY_TIMEOUT_MS = 5000;

/**
 * Platform-specific information for command generation.
 */
export interface PlatformInfo {
    shell: string;
    type: 'cmd' | 'powershell' | 'bash' | 'zsh' | 'fish' | 'other';
}

/**
 * SSH key information.
 */
export interface SSHKeyInfo {
    keyPath: string;
    publicKeyPath: string;
    publicKey: string;
}

/**
 * Manual SSH commands for different platforms.
 */
export interface ManualSSHCommands {
    windows: { keyGen: string; copy: string };
    linux: { keyGen: string; copy: string };
    mac: { keyGen: string; copy: string };
    testCommand: string;
}

interface RemoteSessionIdentity {
    windowId: string;
    connectedAt: string;
}

/**
 * Service for handling SSH connections and key management.
 */
export class ConnectionService {
    /**
     * Get the fixed, OS-specific locations that are allowed for a trusted SSH binary.
     * This avoids resolving executables through PATH, which Sonar flags as security-sensitive.
     *
     * @param binaryName The SSH executable to locate
     * @returns Ordered list of absolute candidate paths to check
     */
    private getTrustedBinaryCandidates(binaryName: TrustedSshBinaryName): string[] {
        const platform = os.platform();
        if (platform === 'win32') {
            const windowsDir = process.env.windir || String.raw`C:\Windows`;
            return [
                path.join(windowsDir, 'System32', 'OpenSSH', `${binaryName}.exe`)
            ];
        }

        if (platform === 'darwin') {
            return [
                `/usr/bin/${binaryName}`
            ];
        }

        return [
            `/usr/bin/${binaryName}`,
            `/bin/${binaryName}`
        ];
    }

    /**
     * Resolve the first existing trusted SSH binary from the platform allowlist.
     * Throws when no fixed system path contains the requested executable.
     *
     * @param binaryName The SSH executable to resolve
     * @returns Absolute path to the trusted binary
     * @throws Error when no trusted binary is found
     */
    private resolveTrustedBinary(binaryName: TrustedSshBinaryName): string {
        const candidates = this.getTrustedBinaryCandidates(binaryName);

        for (const candidate of candidates) {
            try {
                if (fs.existsSync(candidate)) {
                    logger.debug('Resolved trusted SSH binary', {
                        binaryName,
                        path: candidate
                    });
                    return candidate;
                }
            } catch (error) {
                logger.warn('Failed while checking trusted SSH binary path', {
                    binaryName,
                    path: candidate,
                    error: error instanceof Error ? error.message : String(error)
                });
            }
        }

        throw new Error(
            `Unable to locate a trusted ${binaryName} binary. Checked: ${candidates.join(', ')}.`
        );
    }

    /**
     * Spawn an SSH-related process using a previously resolved trusted binary path.
     * Centralizing this keeps all SSH process launches on the same safe code path.
     *
     * @param binaryName The SSH executable to launch
     * @param args Command-line arguments passed to the executable
     * @param options Optional child process spawn options
     * @returns The spawned child process
     */
    private spawnTrustedBinary(
        binaryName: TrustedSshBinaryName,
        args: string[],
        options?: SpawnOptions
    ): ChildProcess {
        try {
            const binaryPath = this.resolveTrustedBinary(binaryName);
            return options ? spawn(binaryPath, args, options) : spawn(binaryPath, args);
        } catch (error) {
            logger.error('Trusted SSH binary resolution failed', {
                binaryName,
                error: error instanceof Error ? error.message : String(error)
            });
            throw error;
        }
    }
    
    
    /**
     * Generate an SSH key pair or recover a missing public key.
     * Uses ed25519 for modern security.
     * 
     * @returns SSH key information or null if generation failed
     */
    public async generateSSHKey(): Promise<SSHKeyInfo | null> {
        logger.info('Generating SSH key pair');

        try {
            const sshDir = path.join(os.homedir(), '.ssh');
            const keyName = 'id_ed25519';
            const keyPath = path.join(sshDir, keyName);
            const publicKeyPath = `${keyPath}.pub`;

            // Check if key already exists
            const keyExists = fs.existsSync(keyPath);

            if (keyExists) {
                logger.debug('SSH key already exists, using existing key');
            } else {
                logger.debug('SSH key does not exist, generating new key');

                // Ensure .ssh directory exists with proper permissions
                if (!fs.existsSync(sshDir)) {
                    fs.mkdirSync(sshDir, { recursive: true, mode: 0o700 });
                    logger.debug('.ssh directory created');
                }

                // Generate ed25519 SSH key pair using spawn with array parameters
                const keygenArgs = [
                    '-t', 'ed25519',
                    '-f', keyPath,
                    '-N', '',
                    '-C', 'zgx-toolkit-vscode-extension'
                ];

                logger.debug('Executing ssh-keygen command');

                await new Promise<void>((resolve, reject) => {
                    const keygenProcess = this.spawnTrustedBinary('ssh-keygen', keygenArgs, {
                        stdio: ['ignore', 'pipe', 'pipe']
                    });

                    let stderr = '';

                    keygenProcess.stderr?.on('data', (data) => {
                        stderr += data.toString();
                    });

                    keygenProcess.on('close', (code) => {
                        if (code === 0) {
                            logger.info('SSH key generated successfully');
                            resolve();
                        } else {
                            logger.error('SSH key generation failed', { exitCode: code, stderr });
                            reject(new Error(`ssh-keygen failed with exit code ${code}: ${stderr}`));
                        }
                    });

                    keygenProcess.on('error', (err) => {
                        logger.error('SSH key generation process error', { error: err.message });
                        reject(err);
                    });
                });
            }

            let publicKey: string;
            try {
                publicKey = fs.readFileSync(publicKeyPath, 'utf8').trim();
            } catch (error) {
                if (!keyExists || !(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
                    throw error;
                }
                publicKey = await this.recoverSSHPublicKey(keyPath, publicKeyPath);
            }

            return {
                keyPath,
                publicKeyPath,
                publicKey
            };
        } catch (error) {
            logger.error('Failed to generate SSH key', { error });
            vscode.window.showErrorMessage(
                `Failed to generate SSH key: ${error instanceof Error ? error.message : 'Unknown error'}`
            );
            return null;
        }
    }

    private async recoverSSHPublicKey(keyPath: string, publicKeyPath: string): Promise<string> {
        logger.info('Recovering missing SSH public key');

        try {
            const publicKey = await new Promise<string>((resolve, reject) => {
                // An explicit empty passphrase makes ssh-keygen fail instead of prompting.
                const keygenProcess = this.spawnTrustedBinary('ssh-keygen', ['-y', '-f', keyPath, '-P', ''], {
                    stdio: ['ignore', 'pipe', 'pipe'],
                    windowsHide: true,
                    signal: AbortSignal.timeout(SSH_PUBLIC_KEY_RECOVERY_TIMEOUT_MS)
                });
                let stdout = '';
                let stderr = '';
                keygenProcess.stdout?.on('data', (data) => { stdout += data.toString(); });
                keygenProcess.stderr?.on('data', (data) => { stderr += data.toString(); });
                keygenProcess.on('error', reject);
                keygenProcess.on('close', (code) => {
                    const derivedKey = stdout.trim();
                    if (code !== 0) {
                        reject(new Error(`ssh-keygen -y failed with exit code ${code}: ${stderr.trim()}`));
                    } else if (derivedKey) {
                        resolve(derivedKey);
                    } else {
                        reject(new Error('ssh-keygen -y returned no public key'));
                    }
                });
            });

            try {
                fs.writeFileSync(publicKeyPath, `${publicKey}\n`, { encoding: 'utf8', flag: 'wx' });
                return publicKey;
            } catch (error) {
                if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
                    return fs.readFileSync(publicKeyPath, 'utf8').trim();
                }
                throw error;
            }
        } catch (error) {
            throw new Error(
                'Could not restore id_ed25519.pub from the existing private key. Restore the matching public key and retry, or use manual setup.',
                { cause: error }
            );
        }
    }

    /**
     * Check if ed25519 SSH key pair exists.
     */
    public hasIDED25519Key(): boolean {
        const sshDir = path.join(os.homedir(), '.ssh');
        const keyPath = path.join(sshDir, 'id_ed25519');
        const publicKeyPath = `${keyPath}.pub`;
        return fs.existsSync(keyPath) && fs.existsSync(publicKeyPath);
    }

    /**
     * Get the platform-specific shell information.
     */
    public getPlatformInfo(): PlatformInfo {
        const config = vscode.workspace.getConfiguration('terminal.integrated');
        const isWindows = os.platform() === 'win32';
        const isMac = os.platform() === 'darwin';

        let shellPath: string | undefined;

        if (isWindows) {
            shellPath = config.get('shell.windows');
        } else if (isMac) {
            shellPath = config.get('shell.osx');
        } else {
            shellPath = config.get('shell.linux');
        }

        // Fallback to system defaults
        if (!shellPath) {
            if (isWindows) {
                shellPath = process.env.COMSPEC || 'cmd.exe';
            } else {
                shellPath = process.env.SHELL || '/bin/bash';
            }
        }

        const shellName = path.basename(shellPath).toLowerCase();

        // Determine shell type
        let shellType: 'cmd' | 'powershell' | 'bash' | 'zsh' | 'fish' | 'other';

        if (shellName.includes('cmd') || shellName.includes('command')) {
            shellType = 'cmd';
        } else if (shellName.includes('powershell') || shellName.includes('pwsh')) {
            shellType = 'powershell';
        } else if (shellName.includes('bash')) {
            shellType = 'bash';
        } else if (shellName.includes('zsh')) {
            shellType = 'zsh';
        } else if (shellName.includes('fish')) {
            shellType = 'fish';
        } else {
            shellType = 'other';
        }

        logger.debug('Detected platform shell', { shellPath, shellType });

        return { shell: shellPath, type: shellType };
    }

    /**
     * Generate SSH arguments for copying a public key.
     * 
     * @param device The device to copy the key to
     * @param publicKey The public key to install
     * @returns Arguments for the SSH executable
     */
    public generateSSHKeyCopyCommand(device: Device, publicKey: string): string[] {
        validateDeviceConfig(device);
        if (!publicKey) {
            throw new Error('Cannot copy an empty SSH public key');
        }

        // Only base64 characters enter the remote shell command, including for key comments.
        const encodedKey = Buffer.from(`${publicKey}\n`, 'utf8').toString('base64');
        const remoteCommand = `mkdir -p ~/.ssh && printf '%s' '${encodedKey}' | base64 -d >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys`;
        const args = ['-l', device.username];
        if (device.port !== 22) {
            args.push('-p', device.port.toString());
        }
        args.push('--', device.host, remoteCommand);
        return args;
    }

    /**
     * Test SSH key connectivity to a device.
     * Uses BatchMode to avoid password prompts.
     * 
     * @param device The device to test
     * @param timeoutMs Timeout in milliseconds (default 15000)
     * @returns True if connection successful, false otherwise
     */
    public async testSSHKeyConnectivity(device: Device, timeoutMs = 15000): Promise<boolean> {
        logger.info('Testing SSH key connectivity', {
            device: device.name,
            host: device.host,
            port: device.port
        });

        // Build SSH args array
        const sshArgs = [
            '-n',
            '-T',
            '-o', 'BatchMode=yes',
            '-o', 'ConnectTimeout=10',
            '-o', 'ServerAliveInterval=5',
            '-o', 'ServerAliveCountMax=2'
        ];

        if (device.port !== 22) {
            sshArgs.push('-p', device.port.toString());
        }

        sshArgs.push(`${device.username}@${device.host}`, 'exit');

        logger.debug('SSH test command', { args: sshArgs });

        return new Promise<boolean>((resolve) => {
            let sshProcess: ChildProcess;
            try {
                sshProcess = this.spawnTrustedBinary('ssh', sshArgs, {
                    stdio: ['ignore', 'pipe', 'pipe']
                });
            } catch (err) {
                logger.error('SSH connectivity test failed to start', {
                    device: device.name,
                    success: false,
                    error: err instanceof Error ? err.message : String(err)
                });
                resolve(false);
                return;
            }

            let settled = false;

            const resolveOnce = (value: boolean) => {
                if (!settled) {
                    settled = true;
                    resolve(value);
                }
            };

            const timeoutHandle = setTimeout(() => {
                logger.warn('SSH connectivity test timed out', {
                    device: device.name,
                    timeout: timeoutMs
                });

                if (sshProcess.exitCode === null && sshProcess.signalCode === null) {
                    try {
                        sshProcess.kill();
                        logger.debug('SSH connectivity test process terminated after timeout', {
                            device: device.name
                        });
                    } catch (killError) {
                        logger.warn('Failed to terminate SSH connectivity test process after timeout', {
                            device: device.name,
                            error: killError instanceof Error ? killError.message : String(killError)
                        });
                    }
                }
                resolveOnce(false);
            }, timeoutMs);

            sshProcess.on('close', (code, signal) => {
                clearTimeout(timeoutHandle);

                const success = code === 0;

                logger.info('SSH connectivity test completed', {
                    device: device.name,
                    success,
                    exitCode: code,
                    signal
                });

                resolveOnce(success);
            });

            sshProcess.on('error', (err) => {
                clearTimeout(timeoutHandle);
                logger.error('SSH connectivity test error', {
                    device: device.name,
                    success: false,
                    error: err.message
                });

                resolveOnce(false);
            });
        });
    }

    /**
     * Registers the DNS hpzgx service with Avahi on the remote ZGX device.
     * This is called after successful SSH connection test during device setup.
     * 
     * @param device The device to register the service on
     * @returns Promise resolving to registration result
     */
    public async registerDNSServiceWithAvahi(device: Device, sudoPassword: string): Promise<DnsServiceRegistrationResult> {
        logger.info('Registering mDNS hpzgx service with the Avahi daemon', { device: device.name });

        try {
            return await dnsServiceRegistration.registerDNSService(device, sudoPassword);
        } catch (error) {
            logger.error('Failed to register mDNS hpzgx service with the Avahi daemon', {
                device: device.name,
                error: error instanceof Error ? error.message : String(error)
            });
            
            return {
                success: false,
                alreadyRegistered: false,
                message: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Check if DNS service file already exists on device
     * 
     * @param device The device to check
     * @returns Promise resolving to file existence result
     */
    public async checkDNSServiceFileExists(device: Device): Promise<{ exists: boolean; error?: string }> {
        logger.info('Checking if mDNS service file exists', { device: device.name });

        try {
            return await dnsServiceRegistration.checkServiceFileExists(device);
        } catch (error) {
            logger.error('Failed to check mDNS service file existence', {
                device: device.name,
                error: error instanceof Error ? error.message : String(error)
            });
            
            return {
                exists: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Validate password for DNS registration
     * 
     * @param device The device to validate password for
     * @param password The password to validate
     * @returns Promise resolving to validation result
     */
    public async validatePasswordForDNS(device: Device, password: string): Promise<{ valid: boolean; isConnectionError: boolean; hostVerificationFailed?: boolean; error?: string }> {
        logger.info('Validating password for mDNS registration', { device: device.name });

        try {
            return await dnsServiceRegistration.validatePassword(device, password);
        } catch (error) {
            logger.error('Failed to validate password for mDNS', {
                device: device.name,
                error: error instanceof Error ? error.message : String(error)
            });

            if (error instanceof SSHHostVerificationError) {
                return { valid: false, isConnectionError: true, hostVerificationFailed: true, error: error.message };
            }
            
            return {
                valid: false,
                isConnectionError: true,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    private async ensureSSHConfigEntry(alias: string, device: Device): Promise<void> {
        try {
            const sshDir = path.join(os.homedir(), '.ssh');
            const cfgPath = path.join(sshDir, 'config');
            if (!fs.existsSync(sshDir)) {
                fs.mkdirSync(sshDir, { recursive: true, mode: 0o700 });
            }

            const existing = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '';
            const hostRegex = new RegExp(String.raw`^Host\s+${alias}(\s|$)`, 'm');

            if (hostRegex.test(existing)) {
                logger.trace(`SSH config alias ${alias} already present; skipping append.`);
                return;
            }

            const block = [
                `Host ${alias}`,
                `  HostName ${device.host}`,
                `  User ${device.username}`,
                `  Port ${device.port}`,
                '  StrictHostKeyChecking ask',
                ''
            ].join('\n');

            const prependNewLine = existing.length > 0 && !existing.endsWith('\n');
            const updated = (prependNewLine ? existing + '\n' : existing) + block;
            fs.writeFileSync(cfgPath, updated, { encoding: 'utf8', mode: 0o600 });
            logger.info(`Appended SSH config alias ${alias}`);
        } catch (error: unknown) {
            logger.error(`Failed to append ssh config alias ${alias}`, { error });
        }
    }

    /**
     * Open an SSH connection using VS Code's Remote-SSH extension.
     * 
     * @param device The device to connect to
     * @param forceNewWindow Whether to force opening in a new window
     * @returns Promise that resolves when connection is initiated
     */
    public async connectViaRemoteSSH(device: Device, forceNewWindow?: boolean): Promise<void> {
        logger.info('Connecting via Remote-SSH', {
            device: device.name,
            host: device.host,
            forceNewWindow
        });

        try {
            const extensionReady = await this.ensureRemoteSSHExtensionReady();
            if (!extensionReady) {
                return;
            }

            const connectLabel = await this.resolveConnectLabel(device);

            // Show progress message
            vscode.window.showInformationMessage(`Connecting to ${device.name}...`);

            // Use Remote Explorer's connection method
            const remoteUri = `vscode-remote://ssh-remote+${connectLabel}/home/${device.username}`;
            logger.debug('Opening remote folder', { uri: remoteUri });
            const preConnectSessionIdentity = await this.getRemoteSessionIdentity(device.id);

            await vscode.commands.executeCommand(
                'vscode.openFolder',
                vscode.Uri.parse(remoteUri),
                { forceNewWindow: forceNewWindow ?? false }
            );

            logger.info('Connection initiated, waiting for remote-side confirmation', { device: device.name });

            // The openFolder command only starts the connection; treat the arrival of the
            // remote side's active session registry entry as the real success signal instead
            // of assuming success immediately (a false positive if the remote never connects).
            const confirmed = await this.waitForRemoteSessionConfirmation(
                device.id,
                REMOTE_SESSION_CONFIRMATION_TIMEOUT_MS,
                preConnectSessionIdentity
            );

            if (confirmed) {
                logger.info('Connection confirmed via active session registry', { device: device.name });
                vscode.window.showInformationMessage(`Successfully connected to ${device.name}!`);
            } else {
                logger.warn('Could not confirm connection within the timeout window', { device: device.name });
                vscode.window.showWarningMessage(
                    `Couldn't confirm the connection to ${device.name}. It may still be establishing - check the new window.`
                );
            }
        } catch (error) {
            logger.error('Failed to connect via Remote-SSH', {
                error: error instanceof Error ? error.message : String(error),
                device: device.name
            });

            await this.handleRemoteSSHConnectionFailure(device);
        }
    }

    /**
     * Ensure the Remote-SSH extension is installed and activated, prompting to install it if missing.
     * @returns true if the extension is ready to use, false if the caller should abort
     */
    private async ensureRemoteSSHExtensionReady(): Promise<boolean> {
        const remoteSSHExtension = vscode.extensions.getExtension('ms-vscode-remote.remote-ssh');

        if (!remoteSSHExtension) {
            logger.warn('Remote-SSH extension not found');

            const install = await vscode.window.showWarningMessage(
                'The Remote-SSH extension is required to connect to remote devices. Would you like to install it?',
                'Install',
                'Cancel'
            );

            if (install === 'Install') {
                logger.debug('User chose to install Remote-SSH extension');
                await vscode.commands.executeCommand(
                    'workbench.extensions.search',
                    '@id:ms-vscode-remote.remote-ssh'
                );
            }
            return false;
        }

        if (!remoteSSHExtension.isActive) {
            logger.debug('Activating Remote-SSH extension');
            await remoteSSHExtension.activate();
        }

        return true;
    }

    /**
     * Wait for the remote side to register its active session entry for a device (the real
     * signal that the Remote-SSH connection succeeded), racing against a bounded timeout.
     *
     * @param deviceId The device identifier to watch for
     * @param timeoutMs Maximum time to wait before giving up
     * @returns true if the device's session entry appeared in time, false if the timeout elapsed
     */
    private async waitForRemoteSessionConfirmation(
        deviceId: string,
        timeoutMs: number,
        preConnectSessionIdentity?: RemoteSessionIdentity
    ): Promise<boolean> {
        return new Promise<boolean>(resolve => {
            let settled = false;
            // Mutable holder (rather than reassigned `let`s) since the onDidChange listener
            // may fire synchronously, before a plain `let` assignment would complete.
            const handles: {
                poll?: ReturnType<typeof setInterval>;
                timeout?: ReturnType<typeof setTimeout>;
                changeSubscription?: vscode.Disposable;
            } = {};

            const finish = (result: boolean) => {
                if (settled) {
                    return;
                }
                settled = true;
                clearInterval(handles.poll);
                clearTimeout(handles.timeout);
                handles.changeSubscription?.dispose();
                resolve(result);
            };

            handles.changeSubscription = remoteSessionRegistryService.onDidChange(entries => {
                if (entries.some(entry => this.isConfirmedSessionForAttempt(entry, deviceId, preConnectSessionIdentity))) {
                    finish(true);
                }
            });

            // The listener above may have fired synchronously and already settled the promise;
            // in that case, don't leave the poll/timeout handles running forever uncleared.
            if (settled) {
                return;
            }

            handles.poll = setInterval(async () => {
                if (await this.hasRemoteSession(deviceId, preConnectSessionIdentity)) {
                    finish(true);
                }
            }, 1000);

            handles.timeout = setTimeout(() => finish(false), timeoutMs);
        });
    }

    private async hasRemoteSession(
        deviceId: string,
        preConnectSessionIdentity?: RemoteSessionIdentity
    ): Promise<boolean> {
        try {
            const entries = await remoteSessionRegistryService.readAll();
            return entries.some(entry => this.isConfirmedSessionForAttempt(entry, deviceId, preConnectSessionIdentity));
        } catch (error) {
            logger.error('Failed to poll active session registry', { error, deviceId });
            return false;
        }
    }

    private async getRemoteSessionIdentity(deviceId: string): Promise<RemoteSessionIdentity | undefined> {
        try {
            const entries = await remoteSessionRegistryService.readAll();
            const existingEntry = entries.find(entry => entry.deviceId === deviceId);
            if (!existingEntry) {
                return undefined;
            }

            return {
                windowId: existingEntry.windowId,
                connectedAt: existingEntry.connectedAt
            };
        } catch (error) {
            logger.error('Failed to read active session registry before connection attempt', { error, deviceId });
            return undefined;
        }
    }

    private isConfirmedSessionForAttempt(
        entry: ActiveSessionEntry,
        deviceId: string,
        preConnectSessionIdentity?: RemoteSessionIdentity
    ): boolean {
        if (entry.deviceId !== deviceId) {
            return false;
        }

        const lastHeartbeatMs = Date.parse(entry.lastHeartbeat);
        if (!Number.isFinite(lastHeartbeatMs) || Date.now() - lastHeartbeatMs > STALE_SESSION_THRESHOLD_MS) {
            return false;
        }

        if (!preConnectSessionIdentity) {
            return true;
        }

        return (
            entry.windowId !== preConnectSessionIdentity.windowId ||
            entry.connectedAt !== preConnectSessionIdentity.connectedAt
        );
    }

    /**
     * Build the SSH connect label, registering a config alias when a non-default port is used.
     */
    private async resolveConnectLabel(device: Device): Promise<string> {
        const connectLabel = buildRemoteConnectLabel(device);
        logger.debug('SSH target', { target: connectLabel, port: device.port });

        if (device.port === 22) {
            return connectLabel;
        }

        await this.ensureSSHConfigEntry(buildRemoteConnectAlias(device), device);
        return connectLabel;
    }

    /**
     * Offer recovery options to the user after a failed Remote-SSH connection attempt.
     */
    private async handleRemoteSSHConnectionFailure(device: Device): Promise<void> {
        // If connection fails, help user add to SSH config
        const addToConfig = await vscode.window.showErrorMessage(
            `Could not connect to ${device.name}. The device might not be in your SSH config. Would you like to add it?`,
            'Add to SSH Config',
            'Try Manual Connection',
            'Cancel'
        );

        const sshCommand = device.port === 22
            ? `ssh ${device.username}@${device.host}`
            : `ssh ${device.username}@${device.host} -p ${device.port}`;

        if (addToConfig === 'Add to SSH Config') {
            logger.debug('User chose to add to SSH config');
            await vscode.commands.executeCommand('remote-ssh.addNewSshHost');

            await vscode.window.showInformationMessage(
                `Please add this SSH host: ${sshCommand}`,
                { modal: false }
            );
        } else if (addToConfig === 'Try Manual Connection') {
            logger.debug('User chose to try manual connection');

            await vscode.window.showInformationMessage(
                `Manual SSH connection command:\n${sshCommand}\n\nAfter successful manual connection, try connecting again through this extension.`,
                { modal: true }
            );
        }
    }

    /**
     * Open a terminal running SSH directly to copy the public key.
     * Returns the terminal for the user to enter their password.
     * 
     * @param device The device to copy the key to
     * @param publicKey The public key to install
     * @returns The VS Code terminal instance
     */
    public async openTerminalForKeyCopy(device: Device, publicKey: string): Promise<vscode.Terminal> {
        logger.info('Opening terminal for SSH key copy', { device: device.name });

        const args = this.generateSSHKeyCopyCommand(device, publicKey);
        const sshPath = this.resolveTrustedBinary('ssh');

        const terminal = vscode.window.createTerminal({
            name: `SSH Auto Setup - ${device.name}`,
            shellPath: sshPath,
            shellArgs: args,
            hideFromUser: false
        });

        terminal.show();

        logger.info('SSH key copy terminal created', { device: device.name });

        return terminal;
    }

    /**
     * Generate platform-specific commands for manual SSH setup.
     * 
     * @param device The device to generate commands for
     * @returns Object containing commands for different platforms
     */
    public generateManualSetupCommands(device: Device): ManualSSHCommands {
        validateDeviceConfig(device);
        const homeDir = os.homedir();
        const sshDir = path.join(homeDir, '.ssh');
        const sshDirExists = fs.existsSync(sshDir);

        // Key generation commands
        const winKeyGenBase = 'ssh-keygen -t ed25519 -f "$Env:USERPROFILE/.ssh/id_ed25519"';
        const posixKeyGenBase = 'ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""';


        const windowsKeyGen = sshDirExists
            ? winKeyGenBase
            : `if (!(Test-Path "$Env:USERPROFILE/.ssh")) { New-Item -ItemType Directory -Path "$Env:USERPROFILE/.ssh" | Out-Null }; ${winKeyGenBase}`;

        const posixPre = 'mkdir -p ~/.ssh && ';
        const linuxKeyGen = `${posixPre}${posixKeyGenBase}`;
        const macKeyGen = `${posixPre}${posixKeyGenBase}`;

        // Key copy commands
        const portSuffix = device.port === 22 ? '' : ` -p ${device.port}`;
        const windowsCopy = `Get-Content -Raw "$Env:USERPROFILE/.ssh/id_ed25519.pub" | ssh${portSuffix} ${device.username}@${device.host} "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"`;
        const posixCopy = `ssh-copy-id${portSuffix} ${device.username}@${device.host}`;

        // Test command (platform-independent)
        const testCommand = `ssh${portSuffix} ${device.username}@${device.host}`;

        return {
            windows: {
                keyGen: windowsKeyGen,
                copy: windowsCopy
            },
            linux: {
                keyGen: linuxKeyGen,
                copy: posixCopy
            },
            mac: {
                keyGen: macKeyGen,
                copy: posixCopy
            },
            testCommand
        };
    }
}

/**
 * Singleton connection service instance.
 */
export const connectionService = new ConnectionService();
