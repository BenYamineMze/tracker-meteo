/**
 * VERSION ANDROID de la trace (D33) : le dessin SVG de la version navigateur.
 *
 * Sur Android, la carte native (react-native-maps) passe par Google Maps, qui demande
 * une clé payante. Le dessin SVG fonctionne partout, sans clé : il montre la forme de
 * la trace, le départ et la position actuelle (sans fond de carte).
 */
export { TrackMap } from "./TrackMap.web";
