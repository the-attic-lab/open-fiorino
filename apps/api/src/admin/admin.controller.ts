import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../auth/auth.guard.js';
import type { User } from '../auth/auth.service.js';
import { ServerAdmins } from '../common/access.js';
import { AdminService } from './admin.service.js';

/** The page of whoever runs the server; every route refuses anyone without the mark, and any MCP token. */
@Controller('admin')
@ServerAdmins()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** For the number by the entry in the menu. */
  @Get()
  waiting() {
    return this.admin.waiting();
  }

  @Get('system')
  system() {
    return this.admin.system();
  }

  @Get('leaving')
  leaving(@CurrentUser() user: User) {
    return this.admin.leaving(user);
  }
}
