import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessLinks } from './access-links.js';
import { Administration } from './administration.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { Passkeys } from './passkeys.js';
import { PasskeysController } from './passkeys.controller.js';
import { Provider } from './provider.js';
import { ProviderController } from './provider.controller.js';
import { Steps } from './steps.js';
import { Ways } from './ways.js';

@Module({
  controllers: [AuthController, PasskeysController, ProviderController],
  providers: [
    AccessLinks,
    Administration,
    AuthService,
    Passkeys,
    Provider,
    Steps,
    Ways,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [Administration, AuthService, Steps, Ways],
})
export class AuthModule {}
