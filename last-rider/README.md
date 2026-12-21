# LAST RIDER

![Aperçu de LAST RIDER](docs/preview.webp)

Prototype de course latérale jouable dans le navigateur, avec la moto de référence fournie. Aucune dépendance externe n’est nécessaire.

## Lancer le jeu

Ouvrir `last-rider/index.html` dans un navigateur moderne. Le jeu fonctionne aussi hors ligne.

## Commandes

- Accélérer : `→` ou `D`
- Freiner : `←` ou `A`
- Sauter : `Espace`, `↑`, `W` ou `Z`
- Pause : `P` ou `Échap`
- Rejouer après une course : `R`
- Sur mobile : utiliser les boutons tactiles à l’écran

## Objectif

Atteindre la ligne de finish avant le rival. Les obstacles au sol retirent 25 % de vie et réduisent la vitesse ; sauter permet de les éviter. La moto est hors service après quatre impacts.

## Graphismes optimisés

- Canvas interne fixe de 960 × 540, mis à l’échelle par le navigateur
- Décors de parallaxe pré-rendus sur des canvas hors écran
- Pool de 64 particules maximum
- Sprite WebP transparent de 21 Ko dérivé de la moto fournie
- Aucun framework, aucune bibliothèque et aucun appel réseau

## Assets

- `assets/haojue-dr-190.webp` : image de référence fournie
- `assets/moto-sprite.webp` : version recadrée et transparente utilisée dans le jeu

## Tests

Depuis la racine du dépôt, avec Node.js 18 ou plus récent :

```bash
node --test last-rider/tests/smoke.cjs
```
