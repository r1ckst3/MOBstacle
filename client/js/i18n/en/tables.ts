// Schach, Memory, Black Jack.
const tables: Record<string, string> = {
    // Gemeinsam
    'Schließen': 'Close', 'Mitspielen': 'Join', 'Hinsetzen': 'Sit down', 'Aufstehen': 'Stand up', 'Aufgeben': 'Resign',
    'Wirklich aufgeben?': 'Really resign?', 'Senden': 'Send', 'Nachricht …': 'Message …', 'Du': 'You',
    'Hier wird gerade gespielt.': 'A game is in progress here.',

    // Theke der Taverne
    'Taverne': 'Tavern', 'Was darf es sein?': 'What can I get you?',
    'Roter Trank · 10 Gold': 'Red potion · 10 gold', 'Blauer Trank · 10 Gold': 'Blue potion · 10 gold',
    'Ein roter Trank für deinen Vorrat.': 'A red potion for your supply.',
    'Gleich getrunken: du fühlst dich besser.': 'Drunk on the spot: you feel better.',
    'Ein blauer Trank: deine Magie füllt sich.': 'A blue potion: your magic is filling up.',
    'Dafür reicht dein Gold nicht.': "You don't have enough gold for that.",
    'Mehr rote Tränke kannst du nicht tragen.': "You can't carry any more red potions.",
    'Deine Magie ist schon voll.': 'Your magic is already full.',

    // Schach
    'Schach': 'Chess', 'Schachbrett': 'Chessboard', 'Schachmatt': 'Checkmate', 'Patt': 'Stalemate',
    'Dreimal dieselbe Stellung': 'Threefold repetition', '50-Züge-Regel': '50-move rule',
    'Zu wenig Material zum Mattsetzen': 'Insufficient mating material', 'Die Zeit ist abgelaufen': 'Time ran out',
    'Aufgabe': 'Resignation', 'Der Gegner ist fort': 'Your opponent left', 'Umwandeln in': 'Promote to',
    'Dame': 'Queen', 'Turm': 'Rook', 'Läufer': 'Bishop', 'Springer': 'Knight', 'Weiß': 'White', 'Schwarz': 'Black',
    'Du (Weiß)': 'You (White)', 'Du (Schwarz)': 'You (Black)',
    '{$name} (Weiß)': '{$name} (White)', '{$name} (Schwarz)': '{$name} (Black)',
    'Du bist am Zug': 'Your move', '{$name} ist am Zug': "{$name}'s move",
    'Du bist am Zug – Schach!': 'Your move – check!', '{$name} ist am Zug – Schach!': "{$name}'s move – check!",
    'Gewonnen!': 'You won!', 'Verloren.': 'You lost.', 'Unentschieden.': 'Draw.',
    '(zählt nicht: zu früh beendet)': "(doesn't count: ended too early)",
    'Gewonnen! {x}': 'You won! {x}', 'Verloren. {x}': 'You lost. {x}', 'Unentschieden. {x}': 'Draw. {x}',
    '{x} (zählt nicht: zu früh beendet)': "{x} (doesn't count: ended too early)",
    '{$name} wartet auf einen Gegner.': '{$name} is waiting for an opponent.',
    'Das Brett ist frei. Jeder hat 5 Minuten Bedenkzeit.': 'The board is free. Each player has 5 minutes.',
    'Du sitzt am Brett': "You're at the board",
    'Warte, bis sich ein zweiter Spieler zu dir setzt …': 'Wait for a second player to join you …',

    // Memory (die Kartennamen kommen in Sätzen vor)
    'Memory': 'Memory', 'König': 'King', 'Hexe': 'Witch', 'Dorfmädchen': 'Village girl', 'Skelett': 'Skeleton', 'Oger': 'Ogre',
    'Krabbe': 'Crab', 'Fledermaus': 'Bat', 'Auge': 'Eye', 'Ratte': 'Rat', 'Schaf': 'Sheep', 'Küken': 'Chick', 'Henne': 'Hen', 'Hahn': 'Rooster', 'Heiltrank': 'Healing potion',
    'Kuchen': 'Cake', 'Axt': 'Axe', 'Truhe': 'Chest', 'Goldmünze': 'Gold coin', 'verdeckt': 'face down',
    'Karte {n}: {x}': 'Card {n}: {x}', '{x}, dein Paar': '{x}, your pair', '{x}, Paar des Gegners': "{x}, opponent's pair",
    '{n} Paar': '{n} pair', '{n} Paare': '{n} pairs', 'Kein Paar …': 'No match …', 'Du bist dran': 'Your turn',
    'Du bist dran – {n} s': 'Your turn – {n} s', '{$name} ist dran – {n} s': "{$name}'s turn – {n} s",
    'Alle Paare sind gefunden.': 'All pairs have been found.', 'Aufgabe.': 'Resignation.', 'Der Gegner ist fort.': 'Your opponent left.',
    'Dreimal kam kein Zug.': 'Three turns passed without a move.',
    'Für eine Revanche setzt euch wieder an den Tisch.': 'For a rematch, sit down at the table again.',
    '{$name} wartet auf einen Mitspieler.': '{$name} is waiting for another player.',
    'Der Tisch ist frei. Zu zweit 15 Paare suchen, 30 Sekunden je Zug.': 'The table is free. Two players hunt for 15 pairs, 30 seconds per turn.',
    'Du sitzt am Memorytisch': "You're at the memory table",

    // Regelblaetter Schach und Memory
    'Schach – die Regeln': 'Chess – the rules', 'Memory – die Regeln': 'Memory – the rules', 'Farben': 'Colours', 'Ziehen': 'Moving', 'Zug': 'Turn',
    'Den König des Gegners schachmatt setzen.': "Checkmate your opponent's king.",
    'Wer Weiß spielt, wird ausgelost. Weiß beginnt.': 'Who plays White is drawn by lot. White starts.',
    'Erst die Figur antippen, dann eines der grünen Felder.': 'Tap the piece first, then one of the green squares.',
    '5 Minuten für die ganze Partie. Läuft deine Uhr ab, hast du verloren. Kann der Gegner nicht mehr mattsetzen, ist es unentschieden.':
        '5 minutes for the whole game. If your clock runs out, you lose. If your opponent can no longer checkmate, it is a draw.',
    'Unentschieden': 'Draw', 'Patt, dreimal dieselbe Stellung, 50-Züge-Regel oder zu wenig Material.': 'Stalemate, threefold repetition, the 50-move rule or insufficient material.',
    'Wer aufgibt oder fortgeht, verliert. Bevor beide zweimal gezogen haben, zählt das nicht.': "Resign or leave and you lose. It doesn't count before both have moved twice.",
    'Mehr von den 15 Paaren finden als der Gegner.': 'Find more of the 15 pairs than your opponent.',
    'Zwei Karten aufdecken. Bei einem Paar bist du noch einmal dran, sonst werden sie wieder verdeckt.': 'Turn over two cards. A pair gives you another turn, otherwise they are turned back.',
    '30 Sekunden je Zug, sonst ist der andere dran. Wer dreimal hintereinander keine Karte aufdeckt, verliert.': '30 seconds per turn, otherwise the other player is up. Turn over no card three times in a row and you lose.',
    'Wer aufgibt oder fortgeht, verliert.': 'Resign or leave and you lose.',

    // Black Jack
    'Black Jack': 'Blackjack', 'Black Jack!': 'Blackjack!', 'Black Jack – die Regeln': 'Blackjack – the rules', 'Spielregeln': 'Game rules',
    'Pik': 'Spades', 'Herz': 'Hearts', 'Karo': 'Diamonds', 'Kreuz': 'Clubs', 'Pik {x}': '{x} of spades', 'Herz {x}': '{x} of hearts',
    'Karo {x}': '{x} of diamonds', 'Kreuz {x}': '{x} of clubs', 'verdeckte Karte': 'face-down card',
    'Ziel': 'Goal', 'Näher an 21 als die Bank, aber nicht darüber.': 'Get closer to 21 than the dealer, without going over.',
    'Karten': 'Cards', '2 bis 10 zählen ihre Zahl, Bube, Dame, König zählen 10, das Ass 1 oder 11.':
        '2 to 10 count as their number, jack (B), queen (D) and king (K) count 10, the ace 1 or 11.',
    'Einsatz': 'Bet', '10, 25 oder 50 Gold aus deinem Spielgold. Mit weniger als 10 Gold spielst du gratis mit, ohne Gewinn.':
        '10, 25 or 50 of your in-game gold. With less than 10 gold you play for free, without winnings.',
    'Geben': 'Deal', 'Jeder bekommt zwei Karten, die Bank eine offene und eine verdeckte.': 'Everyone gets two cards, the dealer one face up and one face down.',
    'Karte': 'Hit', 'Noch eine Karte ziehen. Über 21 ist der Einsatz weg.': 'Draw another card. Go over 21 and your bet is gone.',
    'Halten': 'Stand', 'Keine Karte mehr.': 'No more cards.',
    'Verdoppeln': 'Double down', 'Nur mit den ersten zwei Karten: Einsatz mal zwei, genau eine Karte.': 'Only on your first two cards: double your bet, take exactly one card.',
    'Bank': 'Dealer', 'Die Bank': 'The dealer', 'Bank · {n}': 'Dealer · {n}',
    'Zieht bis 16 und hält ab 17. Hat sie Black Jack, ist die Runde sofort vorbei.': 'Draws to 16, stands on 17. If the dealer has blackjack, the round ends at once.',
    'Gewinn': 'Payout', 'Sieg 1:1, Black Jack (Ass und 10er-Karte) 3:2, aufgerundet. Gleichstand: Einsatz zurück.':
        'A win pays 1:1, blackjack (ace and a 10-card) 3:2, rounded up. Tie: you get your bet back.',
    'Zeit': 'Time', '20 Sekunden je Zug, sonst hältst du. Wer nach dem Geben aufsteht, verliert den Einsatz.':
        '20 seconds per turn, otherwise you stand. Leave after the deal and you lose your bet.',
    'Einsatz {n}': 'Bet {n}', 'gratis': 'free', 'überlegt …': 'thinking …', 'wartet auf die nächste Runde': 'waiting for the next round',
    'Überkauft · {x}': 'Bust · {x}', 'hält · {x}': 'stands · {x}', 'überkauft': 'bust', 'gewonnen': 'won', 'gleich': 'push', 'verloren': 'lost',
    'gewonnen +{n}': 'won +{n}', 'Black Jack! +{n}': 'Blackjack! +{n}', 'verloren −{n}': 'lost −{n}', 'überkauft −{n}': 'bust −{n}',
    'frei': 'open', '{$name} · {n}': '{$name} · {n}', 'Du · {n}': 'You · {n}',
    'Warte auf die anderen …': 'Waiting for the others …', 'Warte auf die anderen … {n} s': 'Waiting for the others … {n} s',
    'Mach deinen Einsatz!': 'Place your bet!', 'Mach deinen Einsatz! {n} s': 'Place your bet! {n} s',
    'Du bist am Zug – {n} s': 'Your move – {n} s', 'Die Bank ist am Zug – {n} s': "Dealer's move – {n} s", '{$name} ist am Zug – {n} s': "{$name}'s move – {n} s",
    'Die nächste Runde beginnt gleich.': 'The next round starts shortly.',
    'Black Jack! Du gewinnst.': 'Blackjack! You win.', 'Du gewinnst.': 'You win.', 'Gleichstand.': 'Push.',
    'Die Bank gewinnt.': 'The dealer wins.', 'Über 21 – die Bank gewinnt.': 'Over 21 – the dealer wins.',
    'Gold: {n}': 'Gold: {n}', 'Gold': 'Gold', '{n} Gold': '{n} gold', 'Am Tisch: {$names}.': 'At the table: {$names}.',
    'Alle Plätze sind belegt.': 'All seats are taken.',
    'Am Tisch: {$names}. Alle Plätze sind belegt.': 'At the table: {$names}. All seats are taken.',
    'Der Tisch ist frei. Einsatz: 10, 25 oder 50 Gold.': 'The table is free. Bet: 10, 25 or 50 gold.',
    'Wirklich? Einsatz weg!': 'Sure? Bet is lost!', 'Gratis mitspielen': 'Play for free',

    // Poker
    'Poker': 'Poker', 'Texas Hold’em – die Regeln': 'Texas hold’em – the rules',
    'Höchste Karte': 'High card', 'Ein Paar': 'One pair', 'Zwei Paare': 'Two pair', 'Drilling': 'Three of a kind', 'Straße': 'Straight',
    'Flush': 'Flush', 'Full House': 'Full house', 'Vierling': 'Four of a kind', 'Straight Flush': 'Straight flush', 'Royal Flush': 'Royal flush',
    'Mit zwei eigenen und fünf gemeinsamen Karten das beste Blatt aus fünf Karten bilden.': 'Make the best five-card hand from your two cards and five shared ones.',
    'Buy-in': 'Buy-in', 'Zu Beginn stimmt der Tisch ab. Die meisten Stimmen gewinnen, bei Gleichstand der kleinere Betrag. Wer ihn nicht hat, steht auf.':
        'The table votes first. Most votes win, a tie picks the smaller amount. Whoever cannot pay it leaves the table.',
    'Blinds': 'Blinds', 'Links vom Geber werden zwei Pflichteinsätze gesetzt. Alle 5 Minuten steigen sie.': 'Two forced bets are posted left of the dealer. They rise every 5 minutes.',
    'Dazukommen': 'Joining', 'Jederzeit möglich. Bei der nächsten Hand zahlst du den Big Blind.': 'Any time. You pay the big blind on the next hand.',
    'Ablauf': 'Order of play', 'Zwei verdeckte Karten, dann drei offene (Flop), eine (Turn) und noch eine (River). Nach jedem Schritt wird gesetzt.':
        'Two hidden cards, then three shared (flop), one (turn) and one more (river). Betting follows each step.',
    'Züge': 'Moves', 'Passen, schieben, mitgehen, erhöhen oder All-in. Erhöht wird mindestens um die letzte Erhöhung.':
        'Fold, check, call, raise or go all-in. A raise is at least as big as the last one.',
    'All-in': 'All-in', 'Wer alles setzt, gewinnt nur den Topf, an dem er beteiligt ist. Der Rest bildet Nebentöpfe.':
        'Go all-in and you can only win the pot you paid into. The rest forms side pots.',
    'Blätter': 'Hands', 'Von oben: Royal Flush, Straight Flush, Vierling, Full House, Flush, Straße, Drilling, Zwei Paare, Ein Paar, Höchste Karte.':
        'From the top: royal flush, straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card.',
    '30 Sekunden je Zug, sonst wird geschoben oder gepasst. Nach drei verschlafenen Zügen wird dein Platz frei.':
        '30 seconds per turn, otherwise you check or fold. Miss three turns and you lose your seat.',
    'Beim Aufstehen bekommst du deine Chips als Gold zurück. Was schon im Topf liegt, bleibt dort.':
        'When you leave, your chips become gold again. Whatever is in the pot stays there.',
    'Dein Gold reicht nicht für den Buy-in.': 'You do not have enough gold for the buy-in.', 'Deine Chips sind aufgebraucht.': 'You are out of chips.',
    'Du hast dreimal nicht gezogen, dein Platz ist wieder frei.': 'You missed three turns, your seat is free again.',
    'Du kannst dich gerade nicht setzen.': "You can't sit down right now.",
    'Wie hoch ist der Buy-in? Stimmt ab! {n} s': 'How high is the buy-in? Vote! {n} s', 'Warte auf einen Mitspieler …': 'Waiting for another player …',
    'Die nächste Hand beginnt gleich.': 'The next hand starts shortly.',
    'Du bist ab der nächsten Hand dabei.': "You're in from the next hand.",
    'Dein Blatt: {x}': 'Your hand: {x}', 'Du gewinnst {n} Chips': 'You win {n} chips', '{$name} gewinnt {n} Chips': '{$name} wins {n} chips',
    'Topf ohne Gegner: {$name} bekommt {n} Chips': 'Uncontested pot: {$name} gets {n} chips',
    'Alle anderen sind ausgestiegen, die Karten bleiben verdeckt.': 'Everyone else is out, the cards stay hidden.',
    'Gleich starke Blätter, der Topf wird geteilt.': 'Equal hands, the pot is split.',
    '{x} schlägt {y} von {$name}': "{x} beats {$name}'s {y}",
    'Gleiche Kombination, höherer Wert: {$a} gegen {$b} von {$name}': "Same hand, higher value: {$a} against {$name}'s {$b}",
    'Gleiche Kombination, Beikarte entscheidet: {$a} gegen {$b} von {$name}': "Same hand, the kicker decides: {$a} against {$name}'s {$b}",
    'Buy-in {n}': 'Buy-in {n}', 'Blinds {n}/{m}': 'Blinds {n}/{m}', '{n} Chips': '{n} chips', 'hat gestimmt': 'has voted', 'passt': 'folded',
    'G': 'D', '{n} Gold · {m}': '{n} gold · {m}', 'Passen': 'Fold', 'Schieben': 'Check', 'Mitgehen {n}': 'Call {n}', 'Erhöhen': 'Raise',
    'Erhöhen auf': 'Raise to', 'Topf: {n}': 'Pot: {n}',
    // Kellerarena (Kämpfernamen, soweit nicht oben)
    'Zauberer': 'Wizard', 'Raufbold': 'Brawler', 'Söldnerin': 'Mercenary', 'Ritter': 'Knight', 'Wächter': 'Guard',
    'Schlange': 'Snake', 'Goblin': 'Goblin', 'Gespenst': 'Spectre', 'Glubschauge': 'Goggle eye',
    'Wetten': 'Bets', 'Blau': 'Blue', 'Rot': 'Red', 'Team Blau': 'Blue team', 'Team Rot': 'Red team',
    'Auf Blau': 'Bet on blue', 'Auf Rot': 'Bet on red', '{n} LP': '{n} HP',
    'Gewinn ×{n}.{m}': 'Payout ×{n}.{m}', 'Einsätze: {n} Gold': 'Stakes: {n} gold',
    'Kampf beginnt in {n} s': 'Fight starts in {n} s', 'Der Kampf läuft!': 'The fight is on!', 'Kampf vorbei': 'Fight over',
    'Du wettest auf den nächsten Kampf.': 'You are betting on the next fight.',
    'Laufende Wette: {n} Gold auf Blau': 'Current bet: {n} gold on blue', 'Laufende Wette: {n} Gold auf Rot': 'Current bet: {n} gold on red',
    'Deine Wette: {n} Gold auf Blau': 'Your bet: {n} gold on blue', 'Deine Wette: {n} Gold auf Rot': 'Your bet: {n} gold on red',
    'Du brauchst mindestens 10 Gold zum Wetten.': 'You need at least 10 gold to bet.',
    'Einsatz zurück.': 'Stake returned.', 'Du bekommst {n} Gold.': 'You get {n} gold.', 'Wette verloren.': 'Bet lost.',
    'Unentschieden!': 'Draw!', 'Team Blau gewinnt!': 'Blue team wins!', 'Team Rot gewinnt!': 'Red team wins!',
    'Unentschieden! Einsatz zurück.': 'Draw! Stake returned.',
    'Team Blau gewinnt! Du bekommst {n} Gold.': 'Blue team wins! You get {n} gold.', 'Team Rot gewinnt! Du bekommst {n} Gold.': 'Red team wins! You get {n} gold.',
    'Team Blau gewinnt! Wette verloren.': 'Blue team wins! Bet lost.', 'Team Rot gewinnt! Wette verloren.': 'Red team wins! Bet lost.'
};
export default tables;
