/**
 * VideoForge AI — Logger (Winston)
 */
'use strict';
const { createLogger, format, transports } = require('winston');
const path = require('path');

const LOGS_DIR = process.env.LOGS_PATH || './data/logs';

const logger = createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    format.json()
  ),
  transports: [
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.printf(({ timestamp, level, message, ...meta }) => {
          const extra = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
          return `${timestamp} [${level}] ${message}${extra}`;
        })
      ),
    }),
    new transports.File({ filename: path.join(LOGS_DIR, 'error.log'),    level: 'error', maxsize: 10485760, maxFiles: 5 }),
    new transports.File({ filename: path.join(LOGS_DIR, 'combined.log'),                 maxsize: 10485760, maxFiles: 10 }),
  ],
  exceptionHandlers: [
    new transports.File({ filename: path.join(LOGS_DIR, 'exceptions.log') }),
  ],
});

module.exports = logger;

