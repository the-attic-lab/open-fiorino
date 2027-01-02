import { Injectable } from '@nestjs/common';
import { AuthService, signupMode, type User } from '../auth/auth.service.js';
import { providerSettings } from '../auth/provider-settings.js';
import { Ways } from '../auth/ways.js';
import { BackupsService } from '../backups/backups.service.js';
import { project } from '../common/project.js';
import { publicUrl } from '../common/public-url.js';
import { Db } from '../db/db.service.js';
import { keyFromEnv } from '../mail/secrets.js';
import { sourceInUse } from '../prices/choice.js';
import { wiborOn } from '../prices/shared-rates.js';
import { salesRegisterOn } from '../things/sales-register.js';
import { waitingOf } from './engine.js';

const env = process.env;
const on = (name: string) => env[name] === 'on';

function secretKeySet(): boolean {
  try {
    return keyFromEnv() !== null;
  } catch {
    return false;
  }
}

/**
 * What the server runs with, for whoever runs it. Only settings of the server: nothing of any home, and of a secret
 * only whether it is set.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    private readonly ways: Ways,
    private readonly backups: BackupsService,
  ) {}

  async waiting(): Promise<{ waiting: number }> {
    return { waiting: waitingOf(await this.backups.copies()) };
  }

  async system() {
    const [copies, prices] = await Promise.all([this.backups.copies(), sourceInUse(this.db)]);
    const provider = providerSettings();
    const minutes = Number(env['MAIL_CHECK_MINUTES'] ?? 30);
    const key = secretKeySet();
    return {
      version: project.version,
      commit: env['OPENFIORINO_COMMIT']?.trim() || null,
      publicUrl: publicUrl(),
      publicUrlSet: !!env['PUBLIC_URL']?.trim(),
      signup: signupMode(),
      ways: this.ways.offered().map((w) => w.name),
      provider: this.ways.on('oidc')
        ? { name: provider.name, issuer: provider.issuer, secretSet: !!provider.clientSecret }
        : null,
      prices: { source: prices.source, keySet: !!prices.key },
      secretKeySet: key,
      outside: { bondTables: on('BOND_TABLES'), wibor: wiborOn(), salesRegister: salesRegisterOn() },
      mail: { on: key, minutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : 30 },
      copies,
      waiting: waitingOf(copies),
    };
  }

  /** What becomes of the administration of the server if this person removes their account. */
  async leaving(user: User): Promise<{ after: 'others' | 'home' | 'nobody' }> {
    return { after: (await this.auth.serverAfter(this.db, user)).after };
  }
}
