import pino from 'pino'

// Create a logger instance for the voting UI
export const logger = pino({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  browser: {
    asObject: true,
  },
})
