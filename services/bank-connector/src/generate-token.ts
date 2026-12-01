/* eslint-disable no-console -- prints the generated token for the user to copy. */
import { randomBytes } from 'node:crypto';

// 32 random bytes → 43 URL-safe characters. Put it in .env and enter the same value in the app.
console.log(randomBytes(32).toString('base64url'));
