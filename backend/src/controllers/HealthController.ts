import type { Request, Response } from 'express';
import type { HealthStatus } from '../types/pdf.js';
import { BaseController } from './BaseController.js';

export class HealthController extends BaseController {
  async getHealth(_req: Request, res: Response): Promise<void> {
    try {
      const payload: HealthStatus = {
        status: 'ok',
        service: 'sep-tools-pdf-backend',
        timestamp: new Date().toISOString(),
      };
      this.handleSuccess(res, payload);
    } catch (error) {
      this.handleError(error, res, 'HealthController.getHealth');
    }
  }
}
