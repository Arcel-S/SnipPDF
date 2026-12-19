import { Router } from 'express';
import type { HealthController } from '../controllers/HealthController.js';
import { asyncErrorWrapper } from '../middleware/asyncErrorWrapper.js';

export function createHealthRoutes(healthController: HealthController): Router {
  const router = Router();

  router.get(
    '/',
    asyncErrorWrapper((req, res) => healthController.getHealth(req, res)),
  );

  return router;
}
