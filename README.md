# Cross Rider

![Aperçu du jeu Cross Rider](docs/preview.png)

Jeu de course de moto-cross autonome, joué dans le navigateur avec HTML, CSS et Canvas. Aucune installation ni dépendance n’est nécessaire.

## Lancer le jeu

Ouvrir `index.html` dans un navigateur moderne. Il fonctionne aussi hors ligne.

## Commandes

- Accélérer : `↑`, `W` ou `Z`
- Freiner / marche arrière : `↓` ou `S`
- Tourner : `←` `→`, `Q` `D` ou `A` `D`
- Pause : `P` ou `Échap`
- Sur mobile : utiliser les boutons tactiles à l’écran

## Objectif

Passer les huit checkpoints dans l’ordre, puis franchir la ligne de départ pour valider un tour. La course se joue en trois tours contre trois adversaires. Rouler hors du circuit réduit la vitesse et la maniabilité.

Le meilleur temps est enregistré localement dans le navigateur.

## Tests

Avec Node.js 18 ou plus récent :

```bash
node --test tests/smoke.cjs
```
