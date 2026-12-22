// Local PeerJS signaling server for the E2E suite (started by Playwright).
import { PeerServer } from 'peer';

PeerServer({ host: '127.0.0.1', port: Number(process.env.PEER_PORT), path: '/' });
