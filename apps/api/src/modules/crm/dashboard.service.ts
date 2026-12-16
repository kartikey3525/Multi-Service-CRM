import { Injectable } from '@nestjs/common';
import type { Actor } from '../../common/actor';
import { DashboardRepository } from './dashboard.repository';

@Injectable()
export class DashboardService {
  constructor(private readonly repository: DashboardRepository) {}
  widgets(actor: Actor) {
    return this.repository.widgets(actor);
  }
}
