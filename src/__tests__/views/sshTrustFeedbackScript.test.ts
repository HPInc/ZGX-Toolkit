/*
 * Copyright ©2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';

const scripts = ['apps/progress/appProgress', 'setup/dnsRegistration/dnsRegistration'];
const troubleshootingUrl = 'https://github.com/HPInc/ZGX-Toolkit/wiki/SSH-Host-Key-Troubleshooting';

function loadScript(script: string) {
    const classes = new Set(['hidden']);
    const elements = Object.fromEntries([
        'progress-fill', 'progress-text', 'password-section', 'password-input', 'password-submit-btn',
        'password-feedback', 'host-trust-actions', 'host-trust-return-btn', 'status-text', 'status-container',
        'password-entry-content', 'registration-state', 'registration-state-icon', 'registration-state-title',
        'registration-state-subtitle', 'back-btn', 'skip-btn'
    ].map(identifier => [identifier, {
        value: '', disabled: false, textContent: '', innerHTML: '', className: '',
        focus: jest.fn(), addEventListener: jest.fn(),
        classList: {
            add: jest.fn((...values: string[]) => values.forEach(value => classes.add(value))),
            remove: jest.fn((...values: string[]) => values.forEach(value => classes.delete(value)))
        }
    }]));
    const documentListeners: Record<string, (...args: any[]) => void> = {};
    const windowListeners: Record<string, (...args: any[]) => void> = {};
    const sentMessages: Record<string, unknown>[] = [];
    const context = {
        document: {
            getElementById: (identifier: string) => elements[identifier],
            addEventListener: (event: string, callback: (...args: any[]) => void) => { documentListeners[event] = callback; }
        },
        window: {
            addEventListener: (event: string, callback: (...args: any[]) => void) => { windowListeners[event] = callback; }
        },
        acquireVsCodeApi: () => ({ postMessage: (message: Record<string, unknown>) => { sentMessages.push({ ...message }); } }),
        setTimeout: jest.fn()
    };
    vm.runInNewContext(fs.readFileSync(path.resolve(process.cwd(), `src/views/${script}.js`), 'utf8'), context);
    documentListeners.DOMContentLoaded();

    const dispatch = (message: Record<string, unknown>) => windowListeners.message({ data: message });
    const click = (identifier: string) => {
        const callback = elements[identifier].addEventListener.mock.calls.find(call => call[0] === 'click')?.[1];
        (callback as () => void)();
    };
    const pressEnter = () => {
        const callback = elements['password-input'].addEventListener.mock.calls.find(call => call[0] === 'keypress')?.[1];
        (callback as (event: { key: string }) => void)({ key: 'Enter' });
    };
    return { elements, sentMessages, dispatch, click, pressEnter };
}

describe.each(scripts)('SSH trust feedback in %s', script => {
    it('shows the detailed warning, clears the secret, and disables password retries', () => {
        const { elements, dispatch, click, pressEnter, sentMessages } = loadScript(script);
        elements['password-input'].value = 'synthetic-password';
        click('password-submit-btn');
        const error = 'Device identity could not be verified. No password was sent.\n\nSHA256:test-fingerprint';

        dispatch({ type: 'passwordValidationResult', valid: false, hostVerificationFailed: true, error });

        expect(elements['password-feedback'].textContent).toBe(error);
        expect(elements['password-input'].value).toBe('');
        expect(elements['password-input'].disabled).toBe(true);
        expect(elements['password-submit-btn'].disabled).toBe(true);
        expect(elements['host-trust-actions'].classList.remove).toHaveBeenCalledWith('hidden');
        elements['password-input'].value = 'another-password';
        click('password-submit-btn');
        pressEnter();
        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-password' }]);
    });

    it('preserves ordinary password retry and backend error text', () => {
        const { elements, dispatch, click, sentMessages } = loadScript(script);
        dispatch({ type: 'passwordValidationResult', valid: false, error: 'Incorrect password. Please try again.' });
        expect(elements['password-feedback'].textContent).toBe('Incorrect password. Please try again.');
        expect(elements['password-input'].disabled).toBe(false);
        expect(elements['password-submit-btn'].disabled).toBe(false);
        expect(elements['host-trust-actions'].classList.remove).not.toHaveBeenCalled();

        elements['password-input'].value = 'synthetic-retry';
        click('password-submit-btn');
        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-retry' }]);
    });

    it('returns through the controller using the existing cancel message', () => {
        const { click, sentMessages } = loadScript(script);
        click('host-trust-return-btn');
        expect(sentMessages).toEqual([{ type: 'cancel' }]);
    });

    it('includes a safe external troubleshooting link without interpolating server data', () => {
        const html = fs.readFileSync(path.resolve(process.cwd(), `src/views/${script}.html`), 'utf8');
        expect(html).toContain(`href="${troubleshootingUrl}" target="_blank" rel="noopener noreferrer"`);
        expect(html).toContain('id="host-trust-actions" class="hidden"');
        expect(html).toContain('role="alert"');
    });
});

describe('mDNS registration progress feedback', () => {
    const script = 'setup/dnsRegistration/dnsRegistration';

    it('shows centered registration progress after password validation succeeds', () => {
        const { elements, dispatch, click, sentMessages } = loadScript(script);
        elements['password-input'].value = 'synthetic-password';
        click('password-submit-btn');

        dispatch({ type: 'passwordValidationResult', valid: true });

        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-password' }]);
        expect(elements['password-submit-btn'].innerHTML).toContain('Verifying...');
        expect(elements['password-entry-content'].classList.add).toHaveBeenCalledWith('hidden');
        expect(elements['registration-state'].classList.remove).toHaveBeenCalledWith('hidden', 'is-success');
        expect(elements['registration-state-icon'].className).toContain('codicon-sync');
        expect(elements['registration-state-icon'].className).toContain('registration-state-icon-progress');
        expect(elements['registration-state-title'].textContent).toBe('Registering mDNS service...');
        expect(elements['registration-state-subtitle'].textContent).toBe('Registering in progress. This only takes a few seconds.');
    });

    it('changes the progress state to a success checkmark after registration completes', () => {
        const { elements, dispatch } = loadScript(script);

        dispatch({ type: 'passwordValidationResult', valid: true });
        dispatch({ type: 'registrationComplete', success: true });

        expect(elements['registration-state'].classList.add).toHaveBeenCalledWith('is-success');
        expect(elements['registration-state-icon'].className).toContain('codicon-pass');
        expect(elements['registration-state-title'].textContent).toBe('mDNS service registered successfully!');
        expect(elements['registration-state-subtitle'].textContent).toBe('Z Toolkit can now find this device on your local network, even if its IP address changes.');
    });

    it('returns to the password form for retryable failures and shows standalone status for other failures', () => {
        const { elements, dispatch } = loadScript(script);

        dispatch({ type: 'passwordValidationResult', valid: true });
        dispatch({ type: 'registrationComplete', success: false, allowRetry: true, error: 'Try again' });
        expect(elements['registration-state'].classList.add).toHaveBeenCalledWith('hidden');
        expect(elements['password-entry-content'].classList.remove).toHaveBeenCalledWith('hidden');

        dispatch({ type: 'passwordValidationResult', valid: true });
        dispatch({ type: 'registrationComplete', success: false, error: 'Registration failed' });
        expect(elements['status-text'].textContent).toBe('Registration failed');
        expect(elements['password-section'].classList.add).toHaveBeenCalledWith('hidden');
        expect(elements['status-container'].classList.remove).toHaveBeenCalledWith('hidden');
    });

    it('renders the progress status and Skip mDNS as a distinct secondary button', () => {
        const html = fs.readFileSync(path.resolve(process.cwd(), 'src/views/setup/dnsRegistration/dnsRegistration.html'), 'utf8');
        const stylesheet = fs.readFileSync(path.resolve(process.cwd(), 'src/views/setup/dnsRegistration/dnsRegistration.css'), 'utf8');
        const skipRule = stylesheet.match(/\.actions #skip-btn\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations ?? '';
        const progressRule = stylesheet.match(/\.registration-state-icon-progress\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations ?? '';
        const iconSizeRule = stylesheet.match(/\.registration-state-icon\.codicon\[class\*='codicon-'\]\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations ?? '';
        const subtitleRule = stylesheet.match(/\.registration-state-subtitle\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations ?? '';

        expect(html).toContain('<output id="registration-state" class="registration-state hidden" aria-live="polite">');
        expect(html).not.toContain('role="status"');
        expect(html).toContain('codicon-sync registration-state-icon registration-state-icon-progress');
        expect(skipRule).toMatch(/border\s*:\s*1px solid var\(--vscode-panel-border\)/);
        expect(skipRule).toMatch(/background-color\s*:\s*#2b2b2b/);
        expect(skipRule).toMatch(/color\s*:\s*#fff/);
        expect(progressRule).toMatch(/animation\s*:\s*spin/);
        expect(iconSizeRule).toMatch(/font-size\s*:\s*64px/);
        expect(subtitleRule).toMatch(/min-height\s*:\s*2\.8em/);
    });
});

describe.each([
    { button: 'back-btn', message: 'back' },
    { button: 'skip-btn', message: 'skipDnsRegistration' }
])('mDNS navigation with $button', ({ button, message }) => {
    const script = 'setup/dnsRegistration/dnsRegistration';
    const controls = ['back-btn', 'skip-btn', 'password-input', 'password-submit-btn'];

    it('posts the navigation message and disables all controls', () => {
        const { elements, click, sentMessages } = loadScript(script);

        click(button);

        expect(sentMessages).toEqual([{ type: message }]);
        for (const control of controls) {
            expect(elements[control].disabled).toBe(true);
        }
    });

    it.each([
        {
            failure: 'password validation',
            responses: [{ type: 'passwordValidationResult', valid: false, error: 'Incorrect password' }],
            passwordDisabled: false
        },
        {
            failure: 'registration with retry',
            responses: [
                { type: 'passwordValidationResult', valid: true },
                { type: 'registrationComplete', success: false, allowRetry: true, error: 'Invalid password' }
            ],
            passwordDisabled: false
        },
        {
            failure: 'registration without retry',
            responses: [
                { type: 'passwordValidationResult', valid: true },
                { type: 'registrationComplete', success: false, error: 'Registration failed' }
            ],
            passwordDisabled: true
        }
    ])('re-enables navigation after $failure failure', ({ responses, passwordDisabled }) => {
        const { elements, dispatch, click, sentMessages } = loadScript(script);
        elements['password-input'].value = 'synthetic-password';
        click('password-submit-btn');
        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-password' }]);
        for (const control of controls) {
            expect(elements[control].disabled).toBe(true);
        }

        for (const response of responses) {
            dispatch(response);
        }

        expect(elements['back-btn'].disabled).toBe(false);
        expect(elements['skip-btn'].disabled).toBe(false);
        expect(elements['password-input'].disabled).toBe(passwordDisabled);
        expect(elements['password-submit-btn'].disabled).toBe(passwordDisabled);
        click(button);
        expect(sentMessages).toEqual([
            { type: 'validatePassword', password: 'synthetic-password' },
            { type: message }
        ]);
        for (const control of controls) {
            expect(elements[control].disabled).toBe(true);
        }
    });
});

describe('mDNS navigation after host verification failure', () => {
    it('blocks Skip and retries after a host verification failure during registration', () => {
        const { elements, dispatch, click, pressEnter, sentMessages } = loadScript('setup/dnsRegistration/dnsRegistration');
        elements['password-input'].value = 'synthetic-password';
        click('password-submit-btn');
        dispatch({ type: 'passwordValidationResult', valid: true });
        dispatch({ type: 'registrationComplete', success: false, hostVerificationFailed: true, error: 'Changed host key' });
        dispatch({ type: 'registrationComplete', success: false, allowRetry: true, error: 'Late failure' });

        expect(elements['skip-btn'].disabled).toBe(true);
        expect(elements['back-btn'].disabled).toBe(false);
        expect(elements['password-input'].disabled).toBe(true);
        expect(elements['password-input'].value).toBe('');
        expect(elements['password-feedback'].textContent).toBe('Changed host key');
        expect(elements['host-trust-actions'].classList.remove).toHaveBeenCalledWith('hidden');
        click('skip-btn');
        click('password-submit-btn');
        pressEnter();
        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-password' }]);
        click('host-trust-return-btn');
        click('back-btn');
        expect(sentMessages).toEqual([
            { type: 'validatePassword', password: 'synthetic-password' },
            { type: 'cancel' },
            { type: 'back' }
        ]);
    });

    it('blocks Skip while retaining Back and Return', () => {
        const { elements, dispatch, click, sentMessages } = loadScript('setup/dnsRegistration/dnsRegistration');
        elements['password-input'].value = 'synthetic-password';
        click('password-submit-btn');
        dispatch({ type: 'passwordValidationResult', valid: false, hostVerificationFailed: true, error: 'Untrusted host' });
        dispatch({ type: 'passwordValidationResult', valid: false, error: 'Late failure' });
        dispatch({ type: 'registrationComplete', success: false, allowRetry: true, error: 'Late failure' });

        expect(elements['skip-btn'].disabled).toBe(true);
        expect(elements['back-btn'].disabled).toBe(false);
        expect(elements['password-input'].disabled).toBe(true);
        expect(elements['password-feedback'].textContent).toBe('Untrusted host');
        click('skip-btn');
        expect(sentMessages).toEqual([{ type: 'validatePassword', password: 'synthetic-password' }]);
        click('host-trust-return-btn');
        click('back-btn');
        expect(sentMessages).toEqual([
            { type: 'validatePassword', password: 'synthetic-password' },
            { type: 'cancel' },
            { type: 'back' }
        ]);
    });
});
