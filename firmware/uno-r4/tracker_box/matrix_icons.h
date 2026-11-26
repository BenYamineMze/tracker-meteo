// Icônes pour la matrice de 12 × 8 LEDs (1 = LED allumée).
//
// La matrice est rouge uniquement : c'est la FORME qui indique le niveau,
// comme un pictogramme. Elle remplace les LEDs de couleur tant qu'elles ne
// sont pas branchées, et reste utile ensuite comme écran d'état.
//
// Les tableaux ne sont pas « const » : la fonction renderBitmap de la
// bibliothèque de la matrice attend un tableau modifiable.
#pragma once

#include <Arduino.h>

// Vert : coche « tout va bien ».
uint8_t ICON_OK[8][12] = {
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,1,1},
  {0,0,0,0,0,0,0,0,0,1,1,0},
  {0,0,0,0,0,0,0,0,1,1,0,0},
  {0,1,1,0,0,0,0,1,1,0,0,0},
  {0,0,1,1,0,0,1,1,0,0,0,0},
  {0,0,0,1,1,1,1,0,0,0,0,0},
  {0,0,0,0,1,1,0,0,0,0,0,0},
};

// Orange : point d'exclamation « vigilance ».
uint8_t ICON_WARNING[8][12] = {
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
};

// Rouge : croix « danger ».
uint8_t ICON_DANGER[8][12] = {
  {0,0,1,1,0,0,0,0,1,1,0,0},
  {0,0,0,1,1,0,0,1,1,0,0,0},
  {0,0,0,0,1,1,1,1,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0},
  {0,0,0,0,1,1,1,1,0,0,0,0},
  {0,0,0,1,1,0,0,1,1,0,0,0},
  {0,0,1,1,0,0,0,0,1,1,0,0},
};

// Pas de réseau : trois points « en attente de connexion », en bas de la matrice.
// Le niveau de sécurité reste calculé localement ; ce symbole s'affiche en alternance.
uint8_t ICON_OFFLINE[8][12] = {
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,0,0,0,0,0,0,0,0,0,0,0},
  {0,1,1,0,0,1,1,0,0,1,1,0},
  {0,1,1,0,0,1,1,0,0,1,1,0},
};

// Enrôlement en cours (en attente d'approbation) : un cadenas.
uint8_t ICON_LOCK[8][12] = {
  {0,0,0,0,1,1,1,1,0,0,0,0},
  {0,0,0,1,0,0,0,0,1,0,0,0},
  {0,0,0,1,0,0,0,0,1,0,0,0},
  {0,0,1,1,1,1,1,1,1,1,0,0},
  {0,0,1,1,1,0,0,1,1,1,0,0},
  {0,0,1,1,1,0,0,1,1,1,0,0},
  {0,0,1,1,1,1,1,1,1,1,0,0},
  {0,0,1,1,1,1,1,1,1,1,0,0},
};
