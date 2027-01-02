// Gespraeche, Witze, Zurufe und Sprueche. Witze sind nachgedichtet, nicht woertlich uebersetzt.
const talk: Record<string, string> = {
    // Todessprueche
    'Du bist tot.': 'You are dead.',
    'Du hast den Löffel abgegeben.': "You've kicked the bucket.",
    'Du bist von uns gegangen.': 'You have departed this world.',
    'Öch nö, nicht schon wieder!': 'Oh no, not again!',
    '... und noch einmal.': '... and once more from the top.',
    'Das war wohl nix.': "Well, that didn't work.",
    'Die Ratten lassen grüßen.': 'The rats send their regards.',
    'Kurz mal die Radieschen von unten ansehen.': 'Off to push up a few daisies.',
    'Heldentum will geübt sein.': 'Heroism takes practice.',
    'Autsch. Das hat bestimmt gezwickt.': 'Ouch. I bet that stung.',

    // Figuren
    'Im Norden ziehen Schatten auf.': 'Shadows are gathering in the north.',
    'Der Zauberer sucht Helfer.': 'The wizard is looking for helpers.',
    'Der Schattenkönig bedroht mein Reich.': 'The Shadow King threatens my realm.',
    'Hilf dem Zauberer, und man wird Lieder über dich singen.': 'Help the wizard and they will sing songs about you.',
    'Nachts höre ich Knochen klappern.': 'At night I hear bones rattling.',
    'Sprich mit dem Zauberer im roten Mantel!': 'Talk to the wizard in the red cloak!',
    'Die Ratten fressen unser Korn.': 'The rats are eating our grain.',
    'Früher war es hier friedlich.': 'It used to be peaceful here.',
    'Ich beobachte den Norden.': "I'm watching the north.",
    'Etwas regt sich dort.': 'Something is stirring up there.',
    'Ich war einst Barde.': 'I was a bard once.',
    'Seit der Schatten kam, fehlen mir die Lieder.': 'Since the shadow came, I have lost my songs.',
    'Der Sonnenstein hielt die Dunkelheit fern.': 'The Sunstone used to keep the darkness away.',
    'Miau!': 'Meow!',
    'Die Krabben horten alles, was glänzt.': 'The crabs hoard anything that shines.',
    'Im Wald treiben Goblins ihr Unwesen.': 'Goblins are up to no good in the forest.',
    'Die Toten im Sand hüten alte Karten.': 'The dead in the sand guard old maps.',
    'Hinter dem Feuer wartet der Schattenkönig.': 'Beyond the fire, the Shadow King waits.',
    'Möge das Licht dich schützen.': 'May the light protect you.',
    'Ah, ein Abenteurer ...': 'Ah, an adventurer ...',
    'Blubb. Sprich mit dem Zauberer.': 'Blub. Talk to the wizard.',
    'Ich schreibe die Chronik dieses Landes.': "I'm writing the chronicle of this land.",
    'Pass auf dich auf.': 'Take care of yourself.',

    // Geschwaetz im Dorf (kurze Blasen)
    'Schönes Wetter heute, oder?': 'Lovely weather today, eh?',
    'Ja, perfekt zum Wäschetrocknen.': 'Yes, perfect laundry weather.',
    'Sag das nicht zu laut.': "Don't say that too loud.",
    'Hast du schon Wasser geholt?': 'Fetched the water yet?',
    'Zweimal! Mein Rücken dankt es mir.': 'Twice! My back says thanks.',
    'Die Ratten waren wieder am Korn.': 'Rats in the grain again.',
    'Der Bauer sucht jemanden dafür.': 'The farmer wants help with that.',
    'Was gibt es heute bei dir?': "What's for dinner at yours?",
    'Eintopf.': 'Stew.',
    'Schon wieder?': 'Again?',
    'Immer noch.': 'Still.',
    'Hast du den Krieger gesehen?': 'Have you seen the warrior?',
    'Der wartet auf einen echten Helden.': "He's waiting for a real hero.",
    'Im Norden rumort es.': 'Rumbling up north.',
    'Zum Glück stehen dort Wachen.': 'Good thing we have guards there.',
    'Meine Hühner legen nicht.': "My hens won't lay.",
    'Hast du sie mal nett gefragt?': 'Have you asked them nicely?',
    'Kommst du später vorbei?': 'Dropping by later?',
    'Gern, ich bringe Brot mit.': "Sure, I'll bring bread.",
    'Abgemacht!': 'Deal!',
    'Der Zauberer hat wieder geknallt.': 'The wizard went bang again.',
    'Solange das Dach draufbleibt.': 'As long as the roof stays on.',
    'Wie geht es der Familie?': "How's the family?",
    'Gut, die Kleinen sind nur laut.': 'Fine. The kids are just loud.',

    // Witze
    'Was ist gelb und kann nicht schwimmen? Ein Bagger. Und warum nicht? Weil er nur einen Arm hat!':
        "What's yellow and can't swim? A digger. Why not? It's only got one arm!",
    'Was macht ein Pirat am Computer? Er drückt die Enter-Taste.':
        "What's a pirate's favorite key? You'd think it's R, but it's Enter. He just loves boarding!",
    'Treffen sich zwei Berge. Sagt der eine: „Ich glaube, ich bin über den Berg.“':
        'One mountain says to another: "Sorry I\'ve been so low lately." "Relax, you\'ve clearly peaked."',
    'Warum können Geister so schlecht lügen? Weil man durch sie hindurchsieht.':
        'Why are ghosts such terrible liars? You can see right through them.',
    'Was ist grün und klopft an die Tür? Ein Klopfsalat.': 'Knock knock. Who\'s there? Lettuce. Lettuce who? Lettuce in, it\'s freezing out here!',
    'Was sagt die Null zur Acht? „Schicker Gürtel!“': 'What did zero say to eight? "Nice belt!"',
    'Wie nennt man ein Kaninchen im Fitnessstudio? Pumpernickel.': 'What do you call a rabbit at the gym? A jacked rabbit.',
    'Warum gehen Ameisen nicht in die Kirche? Sie sind in Sekten.': "Why don't ants go to church? They're in sects.",
    'Was ist weiß und stört beim Essen? Eine Lawine.': "What's white and ruins your dinner? An avalanche.",
    'Kommt ein Skelett zum Arzt. Sagt der Arzt: „Sie kommen aber spät!“':
        'A skeleton walks into the doctor\'s office. The doctor says: "You\'ve left it a bit late!"',
    'Was liegt am Strand und spricht undeutlich? Eine Nuschel.': 'What lies on the beach and never speaks clearly? A mumble mussel.',
    'Was ist braun, klebrig und läuft durch die Wüste? Ein Karamel.': "What's brown, sticky and walks across the desert? A caramel.",

    // Dorfaufgaben
    'Aufgabe erledigt: {x}': 'Task complete: {x}',
    'Bring ihn zu mir ins Dorf, du hast es fast geschafft!': "Bring him to me in the village, you're almost there!",
    'Finde den Mann mit dem Cowboyhut und bring ihn zurück ins Dorf! Zuletzt wurde er im Ödland gesehen.':
        'Find the man with the cowboy hat and bring him back to the village! He was last seen in the badlands.',
    'Howdy! Ich genieße nur die Aussicht.': "Howdy! Just enjoyin' the view.",
    'Ich laufe schon mit jemand anderem.': "I'm already walkin' with someone else.",
    'Howdy! Verlaufen? Ich? ... Na gut, geh voran.': "Howdy! Lost? Me? ... Alright then, lead the way.",
    'Töte den Rattenboss! Eine riesige Ratte frisst unsere Vorräte.': 'Kill the Rat Boss! A giant rat is eating our supplies.',
    'Sie hat sich gerade verkrochen. In etwa einer Minute kommt sie wieder!': "It just crawled into hiding. It'll be back in about a minute!",
    'Gerade hat sie sich verkrochen. Sie kommt in ein paar Minuten wieder.': "It just crawled into hiding. It'll be back in a few minutes.",
    'Feuer mag sie gar nicht. Der Zauberer gibt guten Rattenfängern eine Feuerrolle!':
        'It really hates fire. The wizard gives good rat catchers a fire scroll!',
    'Drei Heiltränke! Mama wird wieder gesund. Danke!': 'Three healing potions! Mom is going to get better. Thank you!',
    'Die kranke Mutter ist versorgt.': 'The sick mother is taken care of.',
    'Meine Mutter ist krank. Bring mir drei Heiltränke!': 'My mom is sick. Bring me three healing potions!',
    'Der Rattenboss ist besiegt.': 'The Rat Boss is defeated.',
    'Da ist er ja! Danke, dass du ihn heimgebracht hast.': 'There he is! Thank you for bringing him home.',
    'Der Mann mit dem Cowboyhut ist zurück.': 'The man with the cowboy hat is back.',

    'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!': 'You already have enough open quests. Finish one of them first!',

    // Holzfaeller
    'Baumstamm': 'Log',
    'Holz': 'Wood',
    'Das Feuer brennt. Danke noch einmal!': 'The fire is burning. Thank you again!',
    'Zerhacke drei Baumstämme im Wald und sammle das Holz ein. ({n}/6)': 'Chop three logs in the forest and collect the wood. ({n}/6)',
    'Ach, mir fehlt die Kraft zum Holzhacken. Nimm meine Axt und zerhacke drei Baumstämme, die im Wald liegen!': 'Oh, I have no strength left to chop wood. Take my axe and chop three logs lying in the forest!',
    'Ein dicker Baumstamm. Ohne Axt geht hier nichts.': 'A thick log. No chance without an axe.',
    'Genug gehackt. Sammle das Holz ein!': 'Enough chopping. Collect the wood!',
    'Tschak! {n}/5': 'Chop! {n}/5',
    'Holz eingesammelt: {n}/6': 'Wood collected: {n}/6',
    'Alles Holz beisammen. Bring es Holzfäller Stefan!': 'You have all the wood. Take it to Stefan the Woodcutter!',
    'Deine neue Waffe wartet, bis du die Axt zurückgibst.': 'Your new weapon waits until you return the axe.',
    'Dein Holz wärmt meine alten Knochen. Du hast schon eine bessere Waffe, also nehme ich die Axt zurück.': 'Your wood warms my old bones. You already have a better weapon, so I will take the axe back.',
    'Dein Holz wärmt meine alten Knochen. Behalte die Axt, sie gehört jetzt dir!': 'Your wood warms my old bones. Keep the axe, it is yours now!',
    'Aufgabe erledigt: Das Holz ist gebracht. Du erhältst 30 Gold.': 'Quest complete: the wood is delivered. You get 30 gold.',

    // Schafe
    'Schafhirte Jan': 'Shepherd Jan',
    'Ein Schafhirte am Dorfrand hat seine Schafe Cosmo, Wanda und Wolly verloren!': 'A shepherd at the edge of the village has lost his sheep Cosmo, Wanda and Wolly!',
    '{$name} ist wieder im Gehege. Noch {n} Schaf fehlt.': '{$name} is back in the pen. {n} sheep still missing.',
    '{$name} ist wieder im Gehege. Noch {n} Schafe fehlen.': '{$name} is back in the pen. {n} sheep still missing.',
    'Alle Schafe sind wieder zu Hause! Danke an {$names}. Für jedes gebrachte Schaf gibt es {n} Gold. Die Belohnung wartet beim Schafhirten.':
        'All the sheep are home again! Thanks to {$names}. Each sheep brought back earns {n} gold. The reward waits for the shepherd.',
    'Ruhig heute. Cosmo, Wanda und Wolly sind draußen auf der Weide.': 'Quiet today. Cosmo, Wanda and Wolly are out in the pasture.',
    'Alle drei sind wieder da. Tausend Dank!': 'All three are back. Thank you so much!',
    'Meine drei Schafe sind weggelaufen! Hier hast du Futter, um sie anzulocken. Bitte bring sie mir zurück!':
        'My three sheep have run off! Here is some feed to lure them. Please bring them back to me!',
    'Du hast Schaffutter bekommen. Tippe ein Schaf an, dann folgt es dir.': "You got some sheep feed. Tap a sheep and it'll follow you.",
    'Es fehlt noch: {$names}. Führ sie durchs Tor ins Gehege.': 'Still missing: {$names}. Lead them through the gate into the pen.',
    'Määäh!': 'Baaaa!',
    'Mäh!': 'Baa!',
    'Mäh! (Es läuft gerade {$name} nach.)': "Baa! (It's following {$name} right now.)",
    'Määäh! ({$name} folgt dir.)': 'Baaaa! ({$name} is following you.)',

    // Krieger, Heiler, Hexe
    'Ich decke deinen Rücken. Geh voran!': "I've got your back. Lead on!",
    'Ich diene gerade einem anderen Helden.': "I'm serving another hero right now.",
    'Beweise dich: Erlege einen Riesen, dann folge ich dir!': "Prove yourself: slay a giant and I'll follow you!",
    'Du bist würdig. Mein Schwert gehört dir!': 'You are worthy. My sword is yours!',
    'Du hast dich bewiesen. Sprich mit dem Krieger im Dorf!': "You've proven yourself. Talk to the warrior in the village!",
    'Dein Leibwächter ist gefallen.': 'Your bodyguard has fallen.',
    'Du bist gefallen. Der Krieger folgt dir erst nach einem neuen Bosskill.': "You fell. The warrior won't follow you again until you kill another boss.",
    'Ruhig, ruhig. Ich habe dich wieder zusammengeflickt.': "Easy now. I've patched you back together.",
    'Quak! Du bist ein Frosch. Hüpf zum Heiler ins Dorf!': "Ribbit! You're a frog. Hop to the healer in the village!",
    'Ein Frosch? Die Hexe wieder! Halt still ... so, schon besser.': "A frog? That witch again! Hold still ... there, much better.",

    // Fest
    'Hurra!': 'Hooray!',
    'Der König ist gefallen!': 'The king has fallen!',
    'Juhu!': 'Woohoo!',
    'Ein Hoch auf unseren Helden!': 'Three cheers for our hero!',
    'Wir sind frei!': 'We are free!',
    'Tanzt mit!': 'Come dance!'
};
export default talk;
