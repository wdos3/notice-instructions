import { createApp } from '../server/app';
import { loadConfig } from '../server/config';

// One application per warm function instance retains its local request limits.
export default createApp({ config: loadConfig(), trustedProxyHops: 1 });
