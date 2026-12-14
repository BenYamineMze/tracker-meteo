/**
 * Accès au module natif Swift « OutingGuard » (modules/outing-guard, D36) : il garde l'app
 * active écran éteint pendant une sortie, et fait prévenir par iOS si l'app est tuée.
 *
 * Il n'existe que dans l'app INSTALLÉE sur iPhone. Dans Expo Go, sur Android et dans un
 * navigateur, `outingGuard` vaut null : l'app suit alors la sortie tant qu'elle est ouverte.
 */
import { requireOptionalNativeModule } from "expo";

/** Point GPS envoyé par iOS. */
type NativeFix = { ts: number; lat: number; lon: number; alt_m: number | null; acc_m: number };

type OutingGuardModule = {
  /** `title` et `body` : la notification affichée si l'app meurt pendant la sortie. */
  start(title: string, body: string): Promise<void>;
  stop(): Promise<void>;
  addListener(event: "onFix", listener: (fix: NativeFix) => void): { remove(): void };
};

export const outingGuard = requireOptionalNativeModule<OutingGuardModule>("OutingGuard");
