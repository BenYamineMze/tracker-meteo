import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { useMqtt } from "@/context/MqttContext";
import { notify } from "@/lib/notifications";
import { isShareCode, normalizeShareCode } from "@/lib/share";
import { loadJson, saveJson } from "@/lib/storage";

type FollowContextValue = {
  /** Codes des personnes que je suis (enregistrés sur ce téléphone ou ce navigateur). */
  followed: string[];
  /** Ajoute une personne à suivre. Renvoie un message d'erreur si le code est invalide. */
  follow: (input: string) => string | null;
  unfollow: (code: string) => void;
};

const FollowContext = createContext<FollowContextValue | null>(null);

/**
 * Côté PROCHE du suivi (D13) : la liste des personnes suivies.
 *
 * Le proche ne fait que LIRE : il s'abonne à share/{code}/# pour chaque
 * personne suivie (via MqttContext) et ne publie jamais rien.
 * Quand une alerte ou un SOS arrive, il reçoit une notification locale.
 */
export function FollowProvider({ children }: { children: ReactNode }) {
  const { setFollowedCodes, shareAlerts, shareStatuses } = useMqtt();
  const [followed, setFollowed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadJson<string[]>("followed", []).then((codes) => {
      setFollowed(codes.filter(isShareCode));
      setLoaded(true);
    });
  }, []);

  // La liste suivie pilote les abonnements MQTT.
  useEffect(() => {
    setFollowedCodes(followed);
  }, [followed, setFollowedCodes]);

  const save = (codes: string[]) => {
    setFollowed(codes);
    saveJson("followed", codes);
  };

  const follow = (input: string): string | null => {
    const code = normalizeShareCode(input);
    if (!isShareCode(code)) return "Code invalide : il fait 8 caractères, par exemple K7Q2-M9XA.";
    if (followed.includes(code)) return null; // déjà suivi : rien à faire
    // Liste lue sur le stockage pas encore chargée : on évite d'écraser l'existant.
    save(loaded ? [...followed, code] : [code]);
    return null;
  };

  const unfollow = (code: string) => save(followed.filter((c) => c !== code));

  // Notification pour chaque NOUVELLE alerte reçue d'une personne suivie.
  const notifiedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const [code, alert] of Object.entries(shareAlerts)) {
      if (notifiedRef.current.has(alert.id)) continue;
      notifiedRef.current.add(alert.id);
      // On ne prévient pas pour une vieille alerte (plus de 30 min) reçue en ouvrant l'app.
      if (Date.now() / 1000 - alert.ts > 30 * 60) continue;
      const name = shareStatuses[code]?.name ?? "Un proche";
      const title = alert.type === "sos" ? `SOS de ${name}` : alert.type === "ok" ? name : `Alerte pour ${name}`;
      notify(title, alert.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareAlerts]);

  return <FollowContext.Provider value={{ followed, follow, unfollow }}>{children}</FollowContext.Provider>;
}

/** Lit la liste des personnes suivies. À utiliser sous `FollowProvider`. */
export function useFollow(): FollowContextValue {
  const value = useContext(FollowContext);
  if (value === null) {
    throw new Error("useFollow doit être utilisé à l'intérieur de <FollowProvider>");
  }
  return value;
}
