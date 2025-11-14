// Error Handling Middleware

import { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

/**
 * Global error handler
 */
export const errorHandler = (err: Error, c: Context) => {
  console.error('Error:', err);

  // Handle HTTP exceptions
  if (err instanceof HTTPException) {
    return c.json(
      {
        error: err.message,
        status: err.status,
      },
      err.status
    );
  }

  // Handle validation errors
  if (err.name === 'ValidationError') {
    return c.json(
      {
        error: 'Validation failed',
        message: err.message,
      },
      400
    );
  }

  // Handle generic errors
  return c.json(
    {
      error: 'Internal server error',
      message: c.env?.ENVIRONMENT === 'development' ? err.message : 'An error occurred',
    },
    500
  );
};

/**
 * Not found handler
 */
export const notFoundHandler = (c: Context) => {
  return c.json(
    {
      error: 'Not found',
      path: c.req.path,
    },
    404
  );
};
