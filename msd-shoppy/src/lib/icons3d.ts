// Icônes 3D (Microsoft Fluent Emoji 3D, licence MIT), hébergées dans /public/images/icons3d.
export const ICONS_3D = ["package", "image", "heart", "sparkles", "truck", "tag", "store", "star", "shield", "wallet", "bell", "message", "search",
  "phone", "gift", "mega", "fire", "key", "job"] as const;
export const icon3d = (name: string) => ((ICONS_3D as readonly string[]).includes(name) ? `/images/icons3d/${name}.webp` : null);
