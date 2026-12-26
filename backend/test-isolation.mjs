import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.STATE_PERSISTENCE_FILE = join(tmpdir(), `twiggy-test-${process.pid}.json`);
