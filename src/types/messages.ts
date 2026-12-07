/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

/**
 * Message type definitions for webview communication.
 * Uses discriminated unions for type-safe message handling.
 */

import { Device, DeviceConfig, DeviceApp } from './devices';

/**
 * Navigation message to switch between views.
 */
export interface NavigateMessage {
    type: 'navigate';
    /** Target view identifier */
    targetView: string;
    /** Optional parameters to pass to the view */
    params?: Record<string, unknown>;
    /** Where to display the view: 'sidebar' or 'editor' */
    panel?: 'sidebar' | 'editor';
}

/**
 * Refresh message to reload current view data.
 */
export interface RefreshMessage {
    type: 'refresh';
}

/**
 * Create device message with configuration data.
 */
export interface CreateDeviceMessage {
    type: 'create-device';
    /** device configuration */
    data: DeviceConfig;
}

/**
 * Update device message with partial updates.
 */
export interface UpdateDeviceMessage {
    type: 'update-device';
    /** device identifier */
    id: string;
    /** Partial device updates */
    updates: Partial<Device>;
}

/**
 * Delete device message.
 */
export interface DeleteDeviceMessage {
    type: 'delete-device';
    /** device identifier */
    id: string;
}

/**
 * Connect to device message.
 */
export interface ConnectDeviceMessage {
    type: 'connect-device';
    /** device identifier */
    id: string;
    /** Whether to open in a new window */
    newWindow?: boolean;
}

/**
 * Setup device message - navigate to SSH setup flow.
 */
export interface SetupDeviceMessage {
    type: 'setup-device';
    /** device identifier */
    id: string;
}

/**
 * Disconnect from device message.
 */
export interface DisconnectDeviceMessage {
    type: 'disconnect-device';
    /** device identifier */
    id: string;
}

/**
 * Discover devices message to start network discovery.
 */
export interface DiscoverDevicesMessage {
    type: 'discover-devices';
    /** Optional discovery options */
    options?: {
        timeout?: number;
        useMdns?: boolean;
    };
}

/**
 * Rediscover a specific device by its DNS instance name.
 */
export interface RediscoverDeviceMessage {
    type: 'rediscover-device';
    /** Device identifier */
    deviceId: string;
    /** DNS instance name to search for */
    dnsInstanceName: string;
    /** Optional discovery timeout in milliseconds */
    timeoutMs?: number;
}

/**
 * Select device message when clicking on a device in the list.
 */
export interface SelectDeviceMessage {
    type: 'select-device';
    /** device identifier */
    id: string;
}

/**
 * Manage apps message to view/modify device applications.
 */
export interface ManageAppsMessage {
    type: 'manage-apps';
    /** device identifier */
    id: string;
}

/**
 * Register DNS message to navigate to DNS service registration.
 */
export interface RegisterDnsMessage {
    type: 'register-dns';
    /** device identifier */
    id: string;
}

export interface SkipDnsRegistrationMessage {
    type: 'skipDnsRegistration';
}

/**
 * Pairing details message to navigate to the pair details view.
 */
export interface PairingDetailsMessage {
    type: 'pairing-details';
    /** group identifier */
    groupId: string;
}

/**
 * Unpair devices message to navigate to the unpair devices view.
 */
export interface UnpairDevicesMessage {
    type: 'unpair-devices';
    /** group identifier */
    groupId: string;
}

/**
 * Update apps message to modify installed applications.
 */
export interface UpdateAppsMessage {
    type: 'update-apps';
    /** device identifier */
    id: string;
    /** Updated applications list */
    apps: DeviceApp[];
}

/**
 * Setup SSH key message to initiate key setup workflow.
 */
export interface SetupSshKeyMessage {
    type: 'setup-ssh-key';
    /** device identifier */
    id: string;
}

/**
 * Test connection message to verify SSH connectivity.
 */
export interface TestConnectionMessage {
    type: 'test-connection';
    /** device identifier */
    id: string;
}

/**
 * Check device reachability message to verify if a specific device is reachable over the network.
 */
export interface CheckDeviceReachabilityMessage {
    type: 'check-device-reachability';
    deviceId: string;
}

/**
 * Refresh all reachability message to trigger a re-evaluation of the reachability status for all devices.
 */
export interface RefreshAllReachabilityMessage {
    type: 'refresh-all-reachability';
}

/**
 * Device manager form state tracking from the webview. Used so background refreshes
 * preserve an open add/edit form instead of closing it while the user is working.
 */
export interface DeviceFormStateMessage {
    type: 'device-form-state';
    mode: 'add' | 'edit' | 'closed';
    deviceId?: string;
}

/**
 * Show error message in the UI.
 */
export interface ShowErrorMessage {
    type: 'show-error';
    /** Error message text */
    message: string;
    /** Optional error details */
    details?: string;
}

/**
 * Show log message to display log output.
 */
export interface ShowLogMessage {
    type: 'show-log';
}

/**
 * Retry message to retry a failed operation.
 */
export interface RetryMessage {
    type: 'retry';
}

/**
 * Navigate back message to go to the previous view.
 */
export interface NavigateBackMessage {
    type: 'navigate-back';
}

/**
 * Quick links message - user clicked a quick links entry.
 */
export interface QuickLinksMessage {
    type: 'quick-links';
    /** link identifier, e.g. 'docs', 'templates' */
    link: string;
}

/**
 * Template select message - user selected a template.
 */
export interface TemplateSelectMessage {
    type: 'template-select';
    /** template identifier, e.g. 'inference', 'fine-tuning' */
    id: string;
}

/**
 * Automatic SSH setup run message - starts automated setup process.
 */
export interface AutomaticRunMessage {
    type: 'automaticRun';
}

/**
 * Automatic SSH setup complete message - verifies setup completion.
 */
export interface AutomaticCompleteMessage {
    type: 'automaticComplete';
}

/**
 * Manual SSH setup copy command message - copies command to clipboard.
 */
export interface ManualCopyCommandMessage {
    type: 'manualCopyCommand';
    /** Command to copy */
    command: string;
}

/**
 * Manual SSH setup complete message - verifies manual setup.
 */
export interface ManualCompleteMessage {
    type: 'manualComplete';
}

/**
 * Close error overlay message - closes the device connection error overlay.
 */
export interface CloseErrorOverlayMessage {
    type: 'close-error-overlay';
}

/**
 * Start fingerprint detection message - triggers device type probe run.
 */
export interface StartFingerprintDetectionMessage {
    type: 'startFingerprintDetection';
}

/**
 * Confirm device type message - user accepted or overrode the detected device type.
 */
export interface ConfirmDeviceTypeMessage {
    type: 'confirmDeviceType';
    /** The confirmed or user-selected device type value */
    deviceType: string;
}

/**
 * Cancel fingerprint message - user cancelled device type detection.
 */
export interface CancelFingerprintDetectionMessage {
    type: 'cancelFingerprintDetection';
}

/**
 * Test connection message - verifies SSH connectivity (setup screens).
 */
export interface TestConnectionSetupMessage {
    type: 'testConnection';
}

/**
 * Password setup continue message - skip SSH key setup and use password authentication.
 */
export interface DefaultContinueMessage {
    type: 'defaultContinue';
}

/**
 * Back navigation message - go to previous view.
 */
export interface BackMessage {
    type: 'back';
}

/**
 * Setup option selected message - user chose a setup method.
 */
export interface SetupOptionSelectedMessage {
    type: 'setup-option-selected';
    /** The selected option: 'automatic', 'manual', or 'password' */
    option: 'automatic' | 'manual' | 'default';
}

/**
 * Setup SSH key complete message - user completed SSH key setup instructions.
 */
export interface SetupSshKeyCompleteMessage {
    type: 'setup-ssh-key-complete';
}

/**
 * Setup complete message - user completed the setup success screen.
 */
export interface SetupCompleteMessage {
    type: 'setup-complete';
}

/**
 * Cancel message - user cancelled an operation.
 */
export interface CancelMessage {
    type: 'cancel';
}

/**
 * Continue to inference instructions message - from app installation complete.
 */
export interface ContinueToInferenceMessage {
    type: 'continue-to-inference';
    /** device identifier */
    deviceId: string;
}

/**
 * Retry failed app installation message - go back to app selection.
 */
export interface RetryFailedMessage {
    type: 'retry-failed';
    /** device identifier */
    deviceId: string;
    /** install or uninstall */
    operation: 'install' | 'uninstall';
    /** Apps that failed to install */
    failedApps: string[];
}

/**
 * Install apps message - proceed with installing selected apps.
 */
export interface InstallAppsMessage {
    type: 'install-apps';
    /** device identifier */
    deviceId: string;
    /** Selected app IDs to install */
    selectedApps: string[];
}

/**
 * Uninstall apps message - proceed with uninstalling selected apps.
 */
export interface UninstallAppsMessage {
    type: 'uninstall-apps';
    /** device identifier */
    deviceId: string;
    /** Selected app IDs to uninstall */
    selectedApps: string[];
}

/**
 * Continue to inference message - skip app installation and go to inference instructions.
 */
export interface ContinueToInferenceAppSelectionMessage {
    type: 'continue-to-inference';
    /** device identifier */
    deviceId: string;
}

/**
 * Check ollama installation message - verify if ollama is installed.
 */
export interface CheckOllamaMessage {
    type: 'check-ollama';
    /** device identifier */
    deviceId: string;
}

/**
 * Ollama status response message - sent from backend to frontend.
 */
export interface OllamaStatusMessage {
    type: 'ollama-status';
    /** device identifier */
    deviceId: string;
    /** Whether ollama is installed */
    isInstalled: boolean;
}

/**
 * Uninstall all apps message - remove all installed apps.
 */
export interface UninstallAllMessage {
    type: 'uninstall-all';
    /** device identifier */
    deviceId: string;
}

/**
 * Continue to finetuning message - proceed to finetuning instructions screen.
 */
export interface ContinueToFinetuning {
    type: 'continue-to-finetuning';
    /** device identifier */
    deviceId: string;
}

/**
 * Check zgx-python-env installation message - verify if zgx-python-env is installed.
 */
export interface CheckZgxPythonEnvMessage {
    type: 'check-zgx-python-env';
    /** device identifier */
    deviceId: string;
}

/**
 * Zgx-python-env status response message - sent from backend to frontend.
 */
export interface ZgxPythonEnvStatusMessage {
    type: 'zgx-python-env-status';
    /** device identifier */
    deviceId: string;
    /** Whether zgx-python-env is installed */
    isInstalled: boolean;
}

/**
 * Verify installations message - check installation status of all apps.
 */
export interface VerifyInstallationsMessage {
    type: 'verify-installations';
    /** device identifier */
    deviceId: string;
    /** App IDs to verify */
    appIds: string[];
}

/**
 * Validate password message - validate sudo password for app installation.
 */
export interface ValidatePasswordMessage {
    type: 'validatePassword';
    /** Password to validate */
    password: string;
}

/**
 * Pair devices message - create a ConnectX Group with selected devices.
 */
export interface PairDevicesMessage {
    type: 'pair-devices';
    /** Array of device IDs to pair */
    deviceIds: string[];
}

/**
 * Confirm unpair message - user confirmed unpairing a ConnectX Group.
 */
export interface ConfirmUnpairMessage {
    type: 'confirm-unpair';
}

/**
 * Password submitted message - contains per-device sudo passwords for ConnectX configuration.
 */
export interface PasswordSubmittedMessage {
    type: 'password-submitted';
    /** Sudo passwords keyed by device identifier */
    passwords: Record<string, string>;
    /** Device IDs to be paired */
    deviceIds: string[];
    /** Device names for display purposes */
    deviceNames: string[];
}

/**
 * Password input cancelled message - user cancelled password input.
 */
export interface PasswordInputCancelledMessage {
    type: 'password-input-cancelled';
}

/**
 * Confirm delete paired device message - user confirmed deletion of a paired device
 * from the warning overlay.
 */
export interface ConfirmDeletePairedDeviceMessage {
    type: 'confirm-delete-paired-device';
    /** device identifier */
    id: string;
    /** group identifier */
    groupId: string;
}

/**
 * Password submitted for delete message - contains per-device sudo passwords for paired device deletion.
 */
export interface PasswordSubmittedForDeleteMessage {
    type: 'password-submitted-for-delete';
    /** Sudo passwords keyed by device identifier */
    passwords: Record<string, string>;
    /** Device ID to delete */
    deviceId: string;
    /** Group ID to unconfigure */
    groupId: string;
}

/**
 * Password input cancelled for delete message - user cancelled password input during paired device deletion.
 */
export interface PasswordInputCancelledForDeleteMessage {
    type: 'password-input-cancelled-for-delete';
    /** Device ID that was being deleted */
    deviceId: string;
}

/**
 * ZRT announcement dismissed message - user dismissed the one-time ZRT product announcement.
 */
export interface ZrtAnnouncementDismissMessage {
    type: 'zrt-announcement-dismiss';
}

/**
 * ZRT announcement "Learn More" message - user clicked Learn More on the ZRT announcement.
 */
export interface ZrtAnnouncementLearnMoreMessage {
    type: 'zrt-announcement-learn-more';
}

/**
 * ZRT info "Learn More" message - user clicked Learn More on the ZRT info modal opened from
 * the "Learn About HP Z Runtime" Quick Links entry.
 */
export interface ZrtInfoLearnMoreMessage {
    type: 'zrt-info-learn-more';
}

/**
 * ZRT info closed message - user closed the ZRT info modal opened from the
 * "Learn About HP Z Runtime" Quick Links entry.
 */
export interface ZrtInfoCloseMessage {
    type: 'zrt-info-close';
}

/**
 * Discriminated union of all possible messages.
 * Use pattern matching to handle messages type-safely.
 */
export type Message =
  | NavigateMessage
  | RefreshMessage
  | CreateDeviceMessage
  | UpdateDeviceMessage
  | DeleteDeviceMessage
  | ConnectDeviceMessage
  | SetupDeviceMessage
  | DisconnectDeviceMessage
  | DiscoverDevicesMessage
  | RediscoverDeviceMessage
  | SelectDeviceMessage
  | ManageAppsMessage
  | RegisterDnsMessage
  | SkipDnsRegistrationMessage
  | PairingDetailsMessage
  | UnpairDevicesMessage
  | UpdateAppsMessage
  | SetupSshKeyMessage
  | TestConnectionMessage
  | ShowErrorMessage
  | ShowLogMessage
  | RetryMessage
  | NavigateBackMessage
  | QuickLinksMessage
  | TemplateSelectMessage
  | AutomaticRunMessage
  | AutomaticCompleteMessage
  | ManualCopyCommandMessage
  | ManualCompleteMessage
  | TestConnectionSetupMessage
  | DefaultContinueMessage
  | BackMessage
  | SetupOptionSelectedMessage
  | SetupSshKeyCompleteMessage
  | SetupCompleteMessage
  | CancelMessage
  | ContinueToInferenceMessage
  | RetryFailedMessage
  | InstallAppsMessage
  | UninstallAppsMessage
  | ContinueToInferenceAppSelectionMessage
  | CheckOllamaMessage
  | OllamaStatusMessage
  | UninstallAllMessage
  | ContinueToFinetuning
  | CheckZgxPythonEnvMessage
  | ZgxPythonEnvStatusMessage
  | VerifyInstallationsMessage
  | ValidatePasswordMessage
  | PairDevicesMessage
  | ConfirmUnpairMessage
  | PasswordSubmittedMessage
  | PasswordInputCancelledMessage
  | ConfirmDeletePairedDeviceMessage
  | PasswordSubmittedForDeleteMessage
  | PasswordInputCancelledForDeleteMessage
  | CloseErrorOverlayMessage
  | StartFingerprintDetectionMessage
  | ConfirmDeviceTypeMessage
  | CancelFingerprintDetectionMessage
  | ZrtAnnouncementDismissMessage
  | ZrtAnnouncementLearnMoreMessage
  | ZrtInfoLearnMoreMessage
  | ZrtInfoCloseMessage
  | CheckDeviceReachabilityMessage
  | RefreshAllReachabilityMessage
  | DeviceFormStateMessage;

/**
 * Helper type to extract message payload by type.
 * Usage: MessagePayload<'create-device'> => CreateDeviceMessage
 */
export type MessagePayload<T extends Message['type']> = Extract<Message, { type: T }>;
