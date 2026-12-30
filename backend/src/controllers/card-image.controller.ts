import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { renderCardSvg } from '../utils/card-image-svg.js';

const cardImageParamsSchema = z.object({
  cardId: z.string().min(1).max(100),
});

/**
 * Route PUBLIQUE de distribution des images SVG des cartes standard.
 * Volontairement sans authentification ni feature flag : les images intégrées
 * aux posts de topic doivent rester lisibles par tous, y compris quand le
 * feature flip `card-games` est désactivé.
 */
export class CardImageController {
  /**
   * GET /api/card-images/:cardId → image/svg+xml généré localement.
   * Carte inconnue → 404.
   */
  async getImage(request: FastifyRequest, reply: FastifyReply) {
    const paramsResult = cardImageParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(404).send({ error: 'Carte inconnue' });
    }

    const svg = renderCardSvg(paramsResult.data.cardId);
    if (svg === null) {
      return reply.status(404).send({ error: 'Carte inconnue' });
    }

    return reply
      .status(200)
      .header('Content-Type', 'image/svg+xml; charset=utf-8')
      .header('Cache-Control', 'public, max-age=86400')
      .send(svg);
  }

  registerRoutes(app: FastifyInstance) {
    app.get('/api/card-images/:cardId', (req, rep) => this.getImage(req, rep));
  }
}

export const cardImageController = new CardImageController();

export async function cardImageRoutes(app: FastifyInstance) {
  cardImageController.registerRoutes(app);
}
