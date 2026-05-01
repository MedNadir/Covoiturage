import { Global, Module } from '@nestjs/common';
import { StripeService } from './stripe.service';

/**
 * Module global Stripe.
 *
 * En le déclarant @Global(), StripeService devient injectable dans tout
 * le projet sans que chaque module ait besoin de l'importer explicitement.
 * Il suffit d'enregistrer StripeModule une seule fois dans AppModule.
 */
@Global()
@Module({
  providers: [StripeService],
  exports: [StripeService],
})
export class StripeModule {}
