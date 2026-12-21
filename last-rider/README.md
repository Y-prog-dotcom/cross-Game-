# LAST RIDER

![Aperçu 3D stylisé de LAST RIDER](docs/preview.png)

Prototype de course de sauvetage en 3D stylisée dans le navigateur, avec WebGL et sans dépendance externe. Le rendu est volontairement léger et stylisé, pas un rendu AAA hyperréaliste.

## Lancer le jeu

Ouvrir `last-rider/index.html` dans un navigateur moderne avec WebGL. Le jeu fonctionne aussi hors ligne.

## Malik et la moto

Malik a 29 ans, est originaire d’Afrique et est un ancien agent de sécurité devenu secouriste indépendant. Courageux, rapide, intelligent et déterminé, il porte un casque intégral noir, une veste de motard renforcée, des gants et des bottes. Sa moto rouge est une DR300 inspirée de la référence fournie.

## Commandes

- Accélérer : `W` ou `↑`
- Freiner : `S` ou `↓`
- Diriger : `A` / `D` ou `←` / `→`
- Dériver : `Espace`
- Wheeling : `Maj`
- Récupérer une victime ou atteindre le point de secours : `E`
- Pause : `P` ou `Échap`
- Sur mobile : utiliser les boutons tactiles à l’écran

## Campagne

1. **Accident sur l’autoroute** : atteins la victime, récupère-la et transporte-la au point de secours.
2. **La poursuite** : transporte un témoin tout en évitant trois poursuivants.
3. **Sauvetage sous pression** : récupère une personne dans une zone dangereuse et échappe à quatre poursuivants.
4. **Course contre la montre** : transporte un blessé au centre médical avant la fin du compte à rebours.

Chaque mission rapporte de l’argent. Entre les missions, tu peux améliorer le moteur, renforcer l’armure ou acheter la DR500. La progression est sauvegardée localement.

## Graphismes et audio

- WebGL avec canvas interne de 960 × 540
- Modèles 3D stylisés construits avec des primitives
- Lumière directionnelle, reflets spéculaires et ombres projetées dynamiques
- Routes, autoroute, bâtiments, circulation, civils, victimes, policiers et poursuivants
- Moteur, sirène et ambiance synthétisés avec WebAudio
- Aucun framework, aucune bibliothèque et aucun appel réseau

## Assets

- `assets/haojue-dr-190.webp` : image de référence fournie
- `assets/moto-sprite.webp` : version recadrée et transparente affichée dans le menu

## Tests

Depuis la racine du dépôt, avec Node.js 18 ou plus récent :

```bash
node --test last-rider/tests/smoke.cjs
```
