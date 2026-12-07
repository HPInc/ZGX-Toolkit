/*
 * Copyright ©2025-2026 HP Development Company, L.P.
 * Licensed under the X11 License. See LICENSE file in the project root for details.
 */

import * as net from 'node:net';
import { DeviceConfig } from '../types/devices';
import { logger } from './logger';

/**
 * Validate the connection fields shared by device creation, updates, and setup.
 */
export function validateDeviceConfig(config: DeviceConfig): void {
    const errors: string[] = [];

    if (typeof config.name !== 'string' || config.name.trim().length === 0) {
        errors.push('invalid device name');
    }

    if (!validateHost(config.host)) {
        errors.push('invalid device host');
    }

    if (!validateUsername(config.username)) {
        errors.push('invalid username');
    }

    if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
        errors.push('invalid port number (must be between 1 and 65535)');
    }

    if (errors.length > 0) {
        logger.warn('device configuration validation failed', { errors });
        throw new Error(`Invalid device configuration: ${errors.join(', ')}`);
    }
}

function validateUsername(username: string): boolean {
    return typeof username === 'string' &&
        !/\s/.test(username) &&
        !username.startsWith('..') &&
        /^[a-zA-Z0-9._\-\\@]+$/.test(username);
}

function validateHost(host: string): boolean {
    if (typeof host !== 'string' || host !== host.trim() || host.length === 0 || host.length > 253) {
        return false;
    }

    if (net.isIPv4(host) || net.isIPv6(host)) {
        return true;
    }

    const hostnameRegex = /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
    return hostnameRegex.test(host);
}
