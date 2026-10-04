import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

// One application per warm function instance retains its local request limits.
export default createApp({ config: loadConfig(), trustedProxyHops: 1 });
