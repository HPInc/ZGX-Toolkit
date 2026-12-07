/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

(function() {
    const vscode = acquireVsCodeApi();

    let passwordInput;
    let passwordSubmitBtn;
    let passwordFeedback;
    let passwordSection;
    let passwordEntryContent;
    let registrationState;
    let registrationStateIcon;
    let registrationStateTitle;
    let registrationStateSubtitle;
    let statusText;
    let hostTrustActions;
    let backBtn;
    let skipBtn;
    let hostVerificationFailed = false;

    document.addEventListener('DOMContentLoaded', function() {
        passwordInput = document.getElementById('password-input');
        passwordSubmitBtn = document.getElementById('password-submit-btn');
        passwordFeedback = document.getElementById('password-feedback');
        passwordSection = document.getElementById('password-section');
        passwordEntryContent = document.getElementById('password-entry-content');
        registrationState = document.getElementById('registration-state');
        registrationStateIcon = document.getElementById('registration-state-icon');
        registrationStateTitle = document.getElementById('registration-state-title');
        registrationStateSubtitle = document.getElementById('registration-state-subtitle');
        statusText = document.getElementById('status-text');
        hostTrustActions = document.getElementById('host-trust-actions');
        backBtn = document.getElementById('back-btn');
        skipBtn = document.getElementById('skip-btn');
        backBtn.addEventListener('click', () => navigate('back'));
        skipBtn.addEventListener('click', () => navigate('skipDnsRegistration'));
        document.getElementById('host-trust-return-btn')?.addEventListener('click', () => {
            vscode.postMessage({ type: 'cancel' });
        });

        if (passwordSubmitBtn) {
            passwordSubmitBtn.addEventListener('click', validatePassword);
        }

        if (passwordInput) {
            passwordInput.addEventListener('keypress', function(e) {
                if (e.key === 'Enter') {
                    validatePassword();
                }
            });
        }
    });

    function navigate(type) {
        if (type === 'skipDnsRegistration' && hostVerificationFailed) return;
        backBtn.disabled = true;
        skipBtn.disabled = true;
        passwordSubmitBtn.disabled = true;
        passwordInput.disabled = true;
        vscode.postMessage({ type });
    }

    function validatePassword() {
        if (hostVerificationFailed || passwordInput.disabled) return;
        const password = passwordInput.value;

        if (!password) {
            showPasswordFeedback('Please enter a password', 'error');
            return;
        }

        // Disable input and button
        passwordInput.disabled = true;
        passwordSubmitBtn.disabled = true;
        backBtn.disabled = true;
        skipBtn.disabled = true;
        passwordSubmitBtn.innerHTML = '<span class="spinner"></span> Verifying...';

        // Hide previous feedback
        hidePasswordFeedback();

        // Send password to extension for validation
        vscode.postMessage({
            type: 'validatePassword',
            password: password
        });
    }

    function showPasswordFeedback(message, type) {
        passwordFeedback.textContent = message;
        passwordFeedback.className = 'password-feedback visible ' + type;
    }

    function hidePasswordFeedback() {
        passwordFeedback.className = 'password-feedback';
    }

    function showHostVerificationFailure(error) {
        hostVerificationFailed = true;
        registrationState.classList.add('hidden');
        registrationState.classList.remove('is-success');
        passwordEntryContent.classList.remove('hidden');
        backBtn.disabled = false;
        skipBtn.disabled = true;
        passwordInput.value = '';
        passwordInput.disabled = true;
        passwordSubmitBtn.disabled = true;
        passwordSubmitBtn.textContent = 'Continue';
        document.getElementById('status-container').classList.add('hidden');
        passwordSection.classList.remove('hidden');
        showPasswordFeedback(error, 'error');
        hostTrustActions?.classList.remove('hidden');
    }

    // Listen for messages from the extension
    window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || !msg.type) return;
        if (hostVerificationFailed && (msg.type === 'passwordValidationResult' || msg.type === 'registrationComplete')) return;

        switch (msg.type) {
            case 'serviceAlreadyRegistered':
                // Service already registered, show success
                statusText.textContent = 'mDNS service already registered!';
                break;

            case 'showPasswordPrompt':
                // Show password section and hide status
                document.getElementById('status-container').classList.add('hidden');
                passwordSection.classList.remove('hidden');
                setTimeout(() => {
                    passwordInput.focus();
                }, 100);
                break;

            case 'passwordValidationResult':
                if (msg.valid) {
                    passwordEntryContent.classList.add('hidden');
                    document.getElementById('status-container').classList.add('hidden');
                    registrationState.classList.remove('hidden', 'is-success');
                    registrationStateIcon.className = 'codicon codicon-sync registration-state-icon registration-state-icon-progress';
                    registrationStateTitle.textContent = 'Registering mDNS service...';
                    registrationStateSubtitle.textContent = 'Registering in progress. This only takes a few seconds.';
                } else {
                    if (msg.hostVerificationFailed === true) {
                        showHostVerificationFailure(msg.error || 'SSH host-key verification failed.');
                        break;
                    }
                    backBtn.disabled = false;
                    showPasswordFeedback(msg.error || 'Invalid password. Please try again.', 'error');
                    skipBtn.disabled = false;
                    passwordInput.disabled = false;
                    passwordSubmitBtn.disabled = false;
                    passwordSubmitBtn.innerHTML = 'Verify Password';
                    passwordInput.value = '';
                    passwordInput.focus();
                }
                break;

            case 'registrationComplete':
                if (msg.success) {
                    registrationState.classList.remove('hidden');
                    registrationState.classList.add('is-success');
                    registrationStateIcon.className = 'codicon codicon-pass registration-state-icon';
                    registrationStateTitle.textContent = 'mDNS service registered successfully!';
                    registrationStateSubtitle.textContent = 'Z Toolkit can now find this device on your local network, even if its IP address changes.';
                } else {
                    if (msg.hostVerificationFailed === true) {
                        showHostVerificationFailure(msg.error || 'SSH host-key verification failed.');
                        break;
                    }
                    statusText.textContent = msg.error || 'mDNS registration failed';
                    registrationState.classList.add('hidden');
                    registrationState.classList.remove('is-success');
                    passwordEntryContent.classList.remove('hidden');
                    backBtn.disabled = false;
                    skipBtn.disabled = false;
                    
                    if (msg.allowRetry) {
                        // Show password section again for retry
                        document.getElementById('status-container').classList.add('hidden');
                        passwordSection.classList.remove('hidden');
                        registrationState.classList.add('hidden');
                        passwordEntryContent.classList.remove('hidden');
                        passwordInput.disabled = false;
                        passwordSubmitBtn.disabled = false;
                        passwordSubmitBtn.innerHTML = 'Verify Password';
                        passwordInput.value = '';
                        showPasswordFeedback(msg.error || 'Invalid password. Please try again.', 'error');
                        passwordInput.focus();
                    } else {
                        passwordSection.classList.add('hidden');
                        document.getElementById('status-container').classList.remove('hidden');
                    }
                }
                break;
        }
    });
})();
