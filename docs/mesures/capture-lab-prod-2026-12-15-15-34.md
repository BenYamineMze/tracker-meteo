# Capture lab contre prod — 15/12/2026 16:34:44

Un relais placé entre le client et le broker recopie les octets, comme un espion sur le même Wi-Fi. Même client (bibliothèque MQTT de l'app), même compte de démonstration (`sportif-demo`, mot de passe inventé), même mesure. Script `scripts/capture-lab-prod.mjs` (`make capture-lab-prod`).

| Ce que l'espion cherche | Lab (1883, en clair) | VPS (443, TLS) |
|---|---|---|
| nom du compte | **lisible** | invisible |
| mot de passe | **lisible** | invisible |
| mesure (temp_c) | **lisible** | invisible |
| nom du topic | **lisible** | invisible |
| nom du serveur | — | lisible (SNI du premier message TLS) |

Résultat des connexions : lab « connecté, mesure publiée » ; VPS « connexion refusée (Connection refused: Not authorized), mais le paquet CONNECT est parti ».

## Lab : premiers octets envoyés (153 au total)

```
0000  10 3a 00 04 4d 51 54 54 04 c2 00 3c 00 0c 63 61  .:..MQTT...<..ca
0010  70 74 75 72 65 2d 64 65 6d 6f 00 0c 73 70 6f 72  pture-demo..spor
0020  74 69 66 2d 64 65 6d 6f 00 12 4d 6f 74 44 65 50  tif-demo..MotDeP
0030  61 73 73 65 2d 44 65 6d 6f 2d 34 32 32 5b 00 18  asse-Demo-422[..
0040  64 65 76 69 63 65 73 2f 62 6f 78 2d 30 31 2f 74  devices/box-01/t
0050  65 6c 65 6d 65 74 72 79 50 cf 7b 22 74 73 22 3a  elemetryP.{"ts":
0060  31 37 36 35 38 31 32 30 30 30 2c 22 74 65 6d 70  1765812000,"temp
0070  5f 63 22 3a 32 31 2e 34 2c 22 68 75 6d 5f 70 63  _c":21.4,"hum_pc
0080  74 22 3a 34 38 2c 22 70 72 65 73 73 5f 68 70 61  t":48,"press_hpa
0090  22 3a 31 30 31 33 2e 32 7d                       ":1013.2}
```

## VPS : premiers octets envoyés (2380 au total)

Le début est le « bonjour » TLS (type 0x16), où seul le nom du serveur est lisible. Tout ce qui suit est chiffré (type 0x17).

```
0000  16 03 01 06 3d 01 00 06 39 03 03 9e e3 34 6b a1  ....=...9....4k.
0010  34 10 c6 27 53 e9 44 ac c0 f9 a4 e8 3e 90 18 4d  4..'S.D.....>..M
0020  a0 66 f7 b7 97 69 77 d0 0c 61 69 20 f9 87 12 b1  .f...iw..ai ....
0030  17 4d d8 47 d7 92 cd f8 8c ae 23 68 37 b9 09 d5  .M.G......#h7...
0040  23 9a 4e 75 a7 2a b8 30 87 62 8a e5 00 68 13 02  #.Nu.*.0.b...h..
0050  13 03 13 01 c0 2f c0 2b c0 30 c0 2c 00 9e c0 27  ...../.+.0.,...'
… (2284 octets de plus)
```

Limite : même chiffré, l'espion voit le nom du serveur, la taille des messages et leur rythme (une mesure toutes les 5 s).
