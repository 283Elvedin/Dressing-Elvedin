# Mon dressing

Petite app web (HTML/CSS/JS, sans installation ni abonnement) pour ranger ses habits en photo et recevoir des idées de tenues.

- **Armoire** : ajoute des photos (plusieurs d'un coup). Le fond est enlevé dans le navigateur, la pièce est rangée par catégorie et accrochée sur un cintre.
- **Styliste** : choisis l'occasion et la météo, swipe les tenues (droite = j'aime, gauche = suivant). Les favorites sont gardées.
- **Mon style** : mots-clés de style, inspirations (images), pièces qui manquent avec liens de recherche, sauvegarde / restauration.

Les photos restent dans le navigateur (IndexedDB), jamais dans ce dépôt. Pense à utiliser « Sauvegarder » de temps en temps.

Le détourage utilise la bibliothèque libre `@imgly/background-removal`, chargée depuis un CDN (la première fois, quelques dizaines de Mo). Si elle ne peut pas se charger, la photo est gardée telle quelle.

## Mettre en ligne (gratuit)
GitHub → Settings → Pages → Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
