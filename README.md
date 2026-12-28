# Sona Ballpark

A full baseball season with AI announcers, real baseball rules and stats, and concession
stands. Made for blind and sighted players alike. For Windows, Linux and Android.

## A tutorial first

Before your first game, your hitting coach offers a tutorial in the batting cage: the sound of
a pitch, how to hear high and low, left and right, batting practice with real timing, letting a
bad pitch go, the power swing, pitching with the meter, the manager keys and the concession
stand. Every step waits for you. It is on the home screen any time (key 7).

## Ways to play

- **Play ball.** You bat and pitch every pitch yourself.
  - Batting: after the windup you hear the ball coming. Its sound moves from left to right
    to show where it is, and its tone shows the height: a higher tone is a higher pitch.
    Press Space when the ball reaches you, at the end of the whoosh. Shift is a power swing.
    Do nothing to take the pitch.
  - Pitching: 1 to 4 choose the pitch (fastball, slider, curveball, changeup). The arrow
    keys or the number pad choose the spot, like a phone keypad: 7, 8, 9 high, 1, 2, 3 low.
    Going past the edge aims just off the plate. Press Space to start the meter, and Space
    again when its tone is highest.
- **Just bat.** You bat, and the computer pitches for your team, quickly.
- **Just pitch.** You pitch, and the computer bats for your team, quickly.
- **Manager.** You run the team and listen while the announcers call the game: steal (T),
  bunt (B), take a pitch (K), intentional walk (W) and pitching changes (P).

## The batting cages

A pitching machine throws to you, and nothing counts in your season. Choose fastballs only or
every kind of pitch, a speed from 55 to 95 miles an hour, a round of 10, 25 or 50 pitches or
until you step out, and which of your hitters steps in. F makes the machine faster, L slower,
S tells you how you're doing, Q steps out. Points: a home run 50, a line drive 25, a fly ball
10, a ground ball 5, a foul 2, and laying off a ball 5. Your best round and longest hit are kept.

## Real baseball

- Nine innings, extra innings, walk-offs, balls and strikes, fouls, walks, strikeouts,
  ground balls, line drives, fly balls, pop-ups, singles to home runs, errors, double plays,
  sacrifice flies, bunts and stolen bases. Pitchers tire, and the bullpen comes in.
- Eight made-up teams, each with nine starters, a bench, five starting pitchers and a
  bullpen with a closer. Every player has his own ratings.
- Played out over thousands of games, the numbers come close to big-league baseball:
  about 4.7 runs per team per game, a .260 batting average, 22% strikeouts and about one
  home run per team per game.
- Stats: a box score with the line score after every game; for the season, batting
  average, on-base and slugging, home runs, runs batted in, stolen bases, and each pitcher's
  wins, losses, earned run average, innings, strikeouts and saves. Standings and league
  leaders. Seasons of 10, 20, 40 or 81 games.

## The ballpark

- **AI announcers:** a play-by-play voice calls every pitch, a color commentator adds stats
  and stories, the stadium announcer calls each batter, and the umpire calls balls and
  strikes. Vendors walk the aisles. On Linux and Windows they are Piper AI voices, which run
  on your own computer; each is downloaded the first time (60 to 120 MB). You choose the
  voice for each job in Settings. On Android they are your phone's voices. Or choose, in
  Settings, to have your screen reader's voice call the game (Linda, Orca on Sona, NVDA, JAWS,
  Narrator, TalkBack), or the computer's own voice.
- **Concession stand:** press C any time. Hot dogs, peanuts, popcorn, nachos, soft pretzels,
  pizza, caramel corn, cotton candy, ice cream in a little helmet, soda, lemonade and water.
  You start with 40 dollars; a win earns 10 more, a loss 4, and each of your home runs 2.
- **Sounds, uncompressed:** every sound is made by the game and kept as 24-bit,
  48,000 Hz stereo WAV: the crowd, the crack of the bat, the pop of the glove, foul balls,
  cheers and groans, fireworks, the grill and the cash register, and the ballpark organ,
  including "Take Me Out to the Ball Game" for the seventh-inning stretch (1908, public domain).

## Made to be accessible

- Works with Linda and Orca on Linux, NVDA, JAWS and Narrator on Windows, and TalkBack on
  Android. Every key also has a button, and the buttons never move during a game.
- S says the situation, O the count, N the pitch count, X shows the box score.
- Easy, Normal and Pro. Large text, high contrast, and volumes for the sounds and the crowd.
- Sighted players see the field, the runners, the fielders, the scoreboard, the ball in
  flight, and the aiming grid with the meter.

## Keys

- Home: 1 play ball, 2 manage, 3 standings, 4 my team's stats, 5 league leaders, 6 settings,
  7 tutorial, 8 just bat, 9 just pitch, 0 batting cages.
- Anywhere: F1 help, F2 app voice, F3 sounds, F4 crowd, Escape back.

## Install

- **Windows:** `SonaBallpark-Setup.exe`, or unzip `SonaBallpark-Windows.zip` and run `SonaBallpark.exe`.
- **Android:** `SonaBallpark.apk`.
- **Linux:** download `SonaBallpark-Linux-Installer.sh` and run `bash SonaBallpark-Linux-Installer.sh`.
  It works on Arch, Debian, Ubuntu, Fedora and NixOS (Sona), and asks for your password only
  if something the game needs is missing. Or unpack `SonaBallpark-Linux.tar.gz` and run
  `sona-ballpark` inside it. From the source: `bash scripts/build-linux.sh`.

## For developers

- `www/baseball.js`: the rules, the stats, the announcers' words and the stands.
  `node tests/test_game.js` checks them, including thousands of games for realistic numbers.
- `www/sounds.js`: every sound. `node tests/sound_check.js [folder]` makes and checks them.
- `www/draw.js`: the field picture. `www/app.js`: the Windows and Android screens.
- `linux/main.js`: the Linux game (GTK 3 with GJS). `tests/run-private-display-test.sh`
  runs its self-test on a hidden screen.

Copyright (C) 2026 Carol and Josh (jhdrummer3). GNU Affero General Public License, version
3 or later. All teams, players, pictures and tunes are original, except "Take Me Out to the
Ball Game", which is in the public domain. Piper voices are from the Piper project.
