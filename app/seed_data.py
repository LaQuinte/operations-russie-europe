"""Jeu de données initial : incidents notables attribués (ou suspectés) à la
Russie en Europe, 2010 → aujourd'hui. Chaque incident porte au moins une source
URL vérifiée. Les coordonnées sont approximatives (lieu de l'incident)."""

SEED_INCIDENTS = [
    {
        "id": "vrbetice-2014",
        "title": "Explosions des dépôts de munitions de Vrbětice (Tchéquie)",
        "description": (
            "Deux explosions dans des dépôts de munitions à Vrbětice, tuant deux employés. "
            "La police tchèque conclut en 2024 que le GRU (unité 29155) est l'auteur des explosions."
        ),
        "occurred_at": "2014-10-16",
        "country": "Tchéquie",
        "lat": 49.24,
        "lon": 17.87,
        "domain": "AGENT_COVERT",
        "method": "SABOTAGE_EXPLOSIF",
        "zone": "nato_eu",
        "dead": 2,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'GRU — unité 29155 (agents « Tchepiga » et « Michkine »)',
        "treaties": ['Souveraineté territoriale tchèque', 'Convention de Vienne (relations diplomatiques)'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2014 Vrbětice ammunition warehouse explosions",
                "url": "https://en.wikipedia.org/wiki/2014_Vrb%C4%9Btice_ammunition_warehouse_explosions",
            }
        ],
    },
    {
        "id": "mh17-2014",
        "title": "Abattage du vol MH17 (Ukraine)",
        "description": (
            "Le vol Malaysia Airlines MH17 est abattu au-dessus du Donbass par un missile "
            "Bouk de provenance russe : 298 morts. Le JIT néerlandais a établi la responsabilité "
            "du 53e brigade antiaérienne russe et condamné trois hommes en 2022."
        ),
        "occurred_at": "2014-07-17",
        "country": "Ukraine",
        "lat": 48.14,
        "lon": 38.63,
        "domain": "MILITAIRE",
        "method": "SURFACE_TO_AIR",
        "zone": "conflict",
        "dead": 298,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "justice",
        "actor": '53e brigade antiaérienne russe (JIT, La Haye)',
        "treaties": ['Convention de Chicago (aviation civile)', 'Conventions de Genève'],
        "trajectory": [[48.02, 38.76], [48.14, 38.63]],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Malaysia Airlines Flight 17",
                "url": "https://en.wikipedia.org/wiki/Malaysia_Airlines_Flight_17",
            }
        ],
    },
    {
        "id": "bundestag-2015",
        "title": "Cyberattaque du Bundestag allemand (APT28)",
        "description": (
            "Piratage massif du réseau informatique du Parlement allemand attribué au groupe "
            "APT28/Fancy Bear lié au GRU par le BfV allemand."
        ),
        "occurred_at": "2015-05-08",
        "country": "Allemagne",
        "lat": 52.5186,
        "lon": 13.376,
        "domain": "CYBER",
        "method": "ESPIONNAGE_CYBER",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'APT28 / Fancy Bear (GRU, unité 26165)',
        "treaties": ["Charte de l'ONU (art. 2§4, souveraineté numérique)"],
        "sources": [
            {
                "publisher": "BBC News",
                "title": "Russia 'was behind German parliament hack'",
                "url": "https://www.bbc.com/news/technology-36284447",
            },
            {
                "publisher": "Wikipedia (de)",
                "title": "Hackerangriffe auf den Deutschen Bundestag",
                "url": "https://de.wikipedia.org/wiki/Hackerangriffe_auf_den_Deutschen_Bundestag",
            },
        ],
    },
    {
        "id": "montenegro-2016",
        "title": "Tentative de coup d'État au Monténégro",
        "description": (
            "Complot visant à prendre d'assaut le parlement et à assassiner le Premier ministre "
            "Milo Đukanović à la veille des élections, pour empêcher l'adhésion à l'OTAN. Deux "
            "agents du GRU condamnés par contumace en 2019 (verdicts ensuite annulés en appel)."
        ),
        "occurred_at": "2016-10-16",
        "country": "Monténégro",
        "lat": 42.44,
        "lon": 19.26,
        "domain": "AGENT_COVERT",
        "method": "COUP_ETAT",
        "zone": "third_country",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'GRU — unité 29155 (complot contre le Parlement)',
        "treaties": ['Souveraineté du Monténégro', "Traité de l'Atlantique Nord (contexte d'adhésion)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2016 Montenegrin coup attempt allegations",
                "url": "https://en.wikipedia.org/wiki/2016_Montenegrin_coup_attempt_allegations",
            }
        ],
    },
    {
        "id": "notpetya-2017",
        "title": "Cyberattaque NotPetya",
        "description": (
            "Attaque par logiciel destructeur lancée via la chaîne d'approvisionnement ukrainienne "
            "M.E.Doc, qui a contaminé des entreprises dans le monde entier (Maersk, Merck…). "
            "Attribuée au GRU par le Royaume-Uni, les États-Unis et plusieurs alliés."
        ),
        "occurred_at": "2017-06-27",
        "country": "Ukraine / international",
        "lat": 50.45,
        "lon": 30.52,
        "domain": "CYBER",
        "method": "SABOTAGE_WIPER",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Sandworm (GRU, unité 74455)',
        "treaties": ['Manuel de Tallinn 2.0', 'Normes ONU de comportement responsable des États'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Petya and NotPetya",
                "url": "https://en.wikipedia.org/wiki/Petya_and_NotPetya",
            }
        ],
    },
    {
        "id": "salisbury-2018",
        "title": "Empoisonnement au Novitchok de Sergei et Yulia Skripal",
        "description": (
            "Tentative d'assassinat au Novitchok à Salisbury par des agents du GRU, identifiés "
            "par la police britannique. L'enquête publique britannique a conclu en 2025 à une "
            "opération directement ordonnée par Poutine."
        ),
        "occurred_at": "2018-03-04",
        "country": "Royaume-Uni",
        "lat": 51.07,
        "lon": -1.8,
        "domain": "AGENT_COVERT",
        "method": "EMPOISONNEMENT",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 4,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'GRU — unité 29155 (« Petrov » et « Boshirov »)',
        "treaties": ["Convention sur l'interdiction des armes chimiques (OIAC)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Poisoning of Sergei and Yulia Skripal",
                "url": "https://en.wikipedia.org/wiki/Poisoning_of_Sergei_and_Yulia_Skripal",
            }
        ],
    },
    {
        "id": "khangoshvili-2019",
        "title": "Assassinat de Zelimkhan Khangoshvili à Berlin",
        "description": (
            "Assassinat d'un militant tchétchène dans le centre de Berlin par un agent du FSB, "
            "Vadim Krasikov, condamné à perpétuité par la justice allemande en décembre 2021."
        ),
        "occurred_at": "2019-08-23",
        "country": "Allemagne",
        "lat": 52.53,
        "lon": 13.39,
        "domain": "AGENT_COVERT",
        "method": "ASSASSINAT",
        "zone": "nato_eu",
        "dead": 1,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "justice",
        "actor": 'FSB — Département V (Vadim Krassikov)',
        "treaties": ['CEDH art. 2 (droit à la vie)', 'Souveraineté allemande'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Assassination of Zelimkhan Khangoshvili",
                "url": "https://en.wikipedia.org/wiki/Assassination_of_Zelimkhan_Khangoshvili",
            }
        ],
    },
    {
        "id": "navalny-2020",
        "title": "Empoisonnement d'Alexeï Navalny au Novitchok",
        "description": (
            "Empoisonnement de l'opposant russe à Tomsk, confirmé par les laboratoires de l'OIAC. "
            "Bellingcat a identifié les agents du FSB impliqués ; l'UE a imposé des sanctions."
        ),
        "occurred_at": "2020-08-20",
        "country": "Russie",
        "lat": 56.49,
        "lon": 84.95,
        "domain": "AGENT_COVERT",
        "method": "EMPOISONNEMENT",
        "zone": "conflict",
        "dead": 0,
        "wounded": 1,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": "FSB — unité d'intervention spécialisée (enquêtes Bellingcat/The Insider)",
        "treaties": ["Convention sur l'interdiction des armes chimiques (OIAC)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Poisoning of Alexei Navalny",
                "url": "https://en.wikipedia.org/wiki/Poisoning_of_Alexei_Navalny",
            }
        ],
    },
    {
        "id": "kosmos-1408-2021",
        "title": "Test antisatellite russe (destruction de Kosmos 1408)",
        "description": (
            "Missile antisatellite tiré contre un satellite russe, générant plus de 1 500 débris "
            "orbitaux ayant forcé l'équipage de l'ISS à s'abriter. Dénoncé comme dangereux par "
            "les États-Unis et l'OTAN."
        ),
        "occurred_at": "2021-11-15",
        "country": "Espace / Russie",
        "lat": 62.93,
        "lon": 40.58,
        "domain": "CYBER",
        "method": "ATTAQUE_SATELLITE",
        "zone": "conflict",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Forces spatiales russes (essai de missile ASAT)',
        "treaties": ["Traité de l'espace de 1967"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Kosmos 1408",
                "url": "https://en.wikipedia.org/wiki/Kosmos_1408",
            }
        ],
    },
    {
        "id": "viasat-2022",
        "title": "Cyberattaque contre le satellite Viasat KA-SAT",
        "description": (
            "Attaque par logiciel destructeur contre le modem KA-SAT une heure avant l'invasion "
            "de l'Ukraine, neutralisant les communications satellitaires ukrainiennes et touchant "
            "des utilisateurs en Europe. Attribuée à la Russie par l'UE, les États-Unis et le Royaume-Uni."
        ),
        "occurred_at": "2022-02-24",
        "country": "Ukraine / Europe",
        "lat": 50.45,
        "lon": 30.52,
        "domain": "CYBER",
        "method": "SABOTAGE_WIPER",
        "zone": "conflict",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'GRU — unité 74455 (wiper AcidRain)',
        "treaties": ["Traité de l'espace de 1967", 'Manuel de Tallinn 2.0'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2022 Viasat hack",
                "url": "https://en.wikipedia.org/wiki/2022_Viasat_hack",
            }
        ],
    },
    {
        "id": "nord-stream-2022",
        "title": "Sabotage des gazoducs Nord Stream",
        "description": (
            "Explosions sous-marines détruisant trois des quatre brins des gazoducs Nord Stream "
            "dans les ZEE danoise et suédoise. L'attribution reste contestée ; l'enquête allemande "
            "vise un Ukrainien, plusieurs capitales évoquent un opérations « grise » liée à la Russie."
        ),
        "occurred_at": "2022-09-26",
        "country": "Mer Baltique",
        "lat": 55.55,
        "lon": 15.5,
        "domain": "MARITIME_INFRA",
        "method": "SABOTAGE_INFRA",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "dispute",
        "actor": 'Opération sous-marine non identifiée (attribution disputée)',
        "treaties": ['CNUDM (droit de la mer)'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2022 Nord Stream pipeline sabotage",
                "url": "https://en.wikipedia.org/wiki/2022_Nord_Stream_pipeline_sabotage",
            }
        ],
    },
    {
        "id": "balticconnector-2023",
        "title": "Avarie du gazoduc Balticconnector (golfe de Finlande)",
        "description": (
            "Gazoduc Estonia-Finlande et un câble de télécommunications endommagés par l'ancre du "
            "navire Newnew Polar Bear. Série d'incidents similaires en Baltique suspectés de sabotage."
        ),
        "occurred_at": "2023-10-08",
        "country": "Finlande / Estonie",
        "lat": 59.9,
        "lon": 25.0,
        "domain": "MARITIME_INFRA",
        "method": "COUPURE_CABLE",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "faisceau_d_indices",
        "actor": 'Navire NewStar (sabotage présumé, enquête finlandaise)',
        "treaties": ['CNUDM', 'Souveraineté finlandaise'],
        "sources": [
            {
                "publisher": "Atlantic Council",
                "title": "How the Baltic Sea nations have tackled suspicious cable cuts",
                "url": "https://www.atlanticcouncil.org/in-depth-research-reports/issue-brief/how-the-baltic-sea-nations-have-tackled-suspicious-cable-cuts/",
            }
        ],
    },
    {
        "id": "moldova-fimi-2024",
        "title": "Ingérence informationnelle lors du référendum européen moldave",
        "description": (
            "Campagne massive de désinformation pro-Kremlin et achat de voix visant à faire "
            "échouer le référendum sur l'adhésion à l'UE. La police moldave a démantelé un réseau "
            "financé par la Russie (plus de 39 millions de dollars)."
        ),
        "occurred_at": "2024-10-20",
        "country": "Moldavie",
        "lat": 47.01,
        "lon": 28.86,
        "domain": "INFORMATION",
        "method": "FIMI",
        "zone": "third_country",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": "Réseaux d'influence prorusses",
        "treaties": ["Non-ingérence dans les affaires intérieures (Charte de l'ONU)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2024 Moldovan European Union referendum",
                "url": "https://en.wikipedia.org/wiki/2024_Moldovan_European_Union_referendum",
            },
            {
                "publisher": "EUvsDisinfo",
                "title": "Disinformation cases database",
                "url": "https://euvsdisinfo.eu/disinformation-cases/",
            },
        ],
    },
    {
        "id": "baltic-cables-2024",
        "title": "Coupures de câbles sous-marins en mer Baltique (Yi Peng 3)",
        "description": (
            "Deux câbles de télécommunications (Suède-Lituanie et Finlande-Allemagne) coupés à "
            "un jour d'intervalle. Le navire chinois Yi Peng 3, surveillé par la marine danoise, "
            "se trouvait à proximité ; enquêtes en cours, sabotage suspecté."
        ),
        "occurred_at": "2024-11-17",
        "country": "Mer Baltique",
        "lat": 55.9,
        "lon": 19.5,
        "domain": "MARITIME_INFRA",
        "method": "COUPURE_CABLE",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "faisceau_d_indices",
        "actor": 'Navires suspectés (Yi Peng 3, Vezhen — enquêtes en cours)',
        "treaties": ['CNUDM', 'Convention de Genève (câbles sous-marins)'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2024 Baltic Sea submarine cable disruptions",
                "url": "https://en.wikipedia.org/wiki/2024_Baltic_Sea_submarine_cable_disruptions",
            }
        ],
    },
    {
        "id": "baltic-gnss-2024",
        "title": "Brouillage GNSS massif en mer Baltique (élevé au rang d'agrégat)",
        "description": (
            "Brouillage systématique du GPS affectant l'aviation civile et le transport maritime "
            "dans les États baltes et la Pologne depuis 2022, attribué par la Finlande et l'Estonie "
            "à des sources russes (Kaliningrad). Suivi quotidien via GPSJam."
        ),
        "occurred_at": "2024-01-01",
        "country": "Baltique / Pologne / États baltes",
        "lat": 58.4,
        "lon": 24.7,
        "domain": "AERIEN_GNSS",
        "method": "BOUILLAGE_GNSS",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Guerre électronique russe (Baltique / Kaliningrad)',
        "treaties": ['Convention de Chicago', 'Règlement des radiocommunications (UIT)'],
        "sources": [
            {
                "publisher": "GPSJam",
                "title": "GPS/GNSS Interference Map (données ADS-B Exchange, CC-BY 4.0)",
                "url": "https://gpsjam.org/",
            }
        ],
    },
    {
        "id": "poland-drones-2025",
        "title": "Incursion massive de drones russes en Pologne (19 à 23 drones)",
        "description": (
            "Une vingtaine de drones Shahed/Gerbera pénètrent l'espace aérien polonais pendant la "
            "nuit du 9 au 10 septembre ; plusieurs abattus par des F-16 polonais et F-35 néerlandais. "
            "La Pologne active l'Article 4 de l'OTAN ; l'OTAN lance l'opération Eastern Sentry."
        ),
        "occurred_at": "2025-09-09",
        "country": "Pologne",
        "lat": 52.2,
        "lon": 23.0,
        "domain": "MILITAIRE",
        "method": "DRONE_INCURSION",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": ["interception_armee", "article_4_otan"],
        "attribution": "officiel",
        "actor": 'Forces armées russes (drones Geran)',
        "treaties": ["Traité de l'Atlantique Nord (art. 4)", 'Souveraineté aérienne polonaise'],
        "trajectory": [[51.8, 24.4], [51.52, 23.54]],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2025 Russian drone incursion into Poland",
                "url": "https://en.wikipedia.org/wiki/2025_Russian_drone_incursion_into_Poland",
            },
            {
                "publisher": "Security Council Report",
                "title": "Emergency Briefing on Drone Incursion into Poland",
                "url": "https://www.securitycouncilreport.org/whatsinblue/2025/09/emergency-briefing-on-drone-incursion-into-poland.php",
            },
        ],
    },
    {
        "id": "estonia-mig31-2025",
        "title": "Violation de l'espace aérien estonien par trois MiG-31",
        "description": (
            "Trois MiG-31 russes armés pénètrent environ 10 km dans l'espace aérien estonien près "
            "de l'île de Vaindloo, transpondeurs coupés, pendant 12 minutes. Interceptés par des "
            "F-35 de la Baltic Air Policing ; l'Estonie active l'Article 4."
        ),
        "occurred_at": "2025-09-19",
        "country": "Estonie",
        "lat": 59.7,
        "lon": 25.4,
        "domain": "MILITAIRE",
        "method": "VIOLATION_ESPACE_AERIEN",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": ["interception_armee", "article_4_otan"],
        "attribution": "officiel",
        "actor": 'Forces aérospatiales russes (MiG-31)',
        "treaties": ['Convention de Chicago', 'Souveraineté aérienne estonienne'],
        "trajectory": [[59.9, 24.4], [59.83, 25.57]],
        "sources": [
            {
                "publisher": "NATO",
                "title": "Statement by the North Atlantic Council on recent airspace violations by Russia",
                "url": "https://www.nato.int/en/about-us/official-texts-and-resources/official-texts/2025/09/23/statement-by-the-north-atlantic-council-on-recent-airspace-violations-by-russia",
            },
            {
                "publisher": "Euronews",
                "title": "Estonia triggers NATO Article 4 after Russian fighter jet airspace violation",
                "url": "https://www.euronews.com/2025/09/19/russian-fighter-jets-violated-estonias-airspace-authorities-say",
            },
        ],
    },
    {
        "id": "kohver-2014",
        "title": "Enlèvement de l'agent estonien Eston Kohver",
        "description": (
            "Un officier du service de contre-espionnage estonien (Kapo) est enlevé sur le "
            "territoire estonien par des agents du FSB russes, transpondeur brouillé. Il est "
            "condamné en Russie puis échangé contre un espion russe en 2015."
        ),
        "occurred_at": "2014-09-05",
        "country": "Estonie",
        "lat": 59.16,
        "lon": 27.45,
        "domain": "AGENT_COVERT",
        "method": "ENLEVEMENT",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": ["violation_traite"],
        "attribution": "officiel",
        "actor": "FSB (agents d'enlèvement)",
        "treaties": ['Souveraineté territoriale estonienne', "Charte de l'ONU (art. 2§4)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Eston Kohver",
                "url": "https://en.wikipedia.org/wiki/Eston_Kohver",
            }
        ],
    },
    {
        "id": "gebrev-2015",
        "title": "Empoisonnement d'Emilian Gebrev en Bulgarie",
        "description": (
            "L'homme d'affaires bulgare Emilian Gebrev, armateur de munitions vendues à "
            "l'Ukraine, ainsi que son fils et un employé, sont empoisonnés à Sofia en mai 2015. "
            "La Bulgarie a demandé l'extradition de trois officiers du GRU soupçonnés, dont "
            "les suspects de Salisbury."
        ),
        "occurred_at": "2015-04-28",
        "country": "Bulgarie",
        "lat": 42.7,
        "lon": 23.32,
        "domain": "AGENT_COVERT",
        "method": "EMPOISONNEMENT",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 3,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": "GRU (empoisonnement d'Emilian Gebrev)",
        "treaties": ["Convention sur l'interdiction des armes chimiques (OIAC)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Novichok agent (section Poisoning of Emilian Gebrev)",
                "url": "https://en.wikipedia.org/wiki/Novichok",
            }
        ],
    },
    {
        "id": "macron-leaks-2017",
        "title": "Fuite des e-mails de campagne d'Emmanuel Macron (MacronLeaks)",
        "description": (
            "Environ 9 Go de documents internes de la campagne présidentielle française fuitent "
            "à quelques heures de l'interdiction de campagne. Les analystes attribuent l'opération "
            "aux hackeurs d'APT28 (GRU), sans confirmation de l'ANSSI ; relayée massivement par "
            "les comptes pro-Kremlin."
        ),
        "occurred_at": "2017-05-05",
        "country": "France",
        "lat": 48.8566,
        "lon": 2.3522,
        "domain": "CYBER",
        "method": "ESPIONNAGE_CYBER",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "faisceau_d_indices",
        "actor": "APT28 et relais d'influence prorusses",
        "treaties": ["Non-ingérence électorale (Charte de l'ONU)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2017 Macron e-mail leaks",
                "url": "https://en.wikipedia.org/wiki/2017_Macron_e-mail_leaks",
            }
        ],
    },
    {
        "id": "amesbury-2018",
        "title": "Empoisonnement au Novitchok d'Amesbury (décès de Dawn Sturgess)",
        "description": (
            "Deux résidents britanniques sont empoisonnés au Novitchok à Amesbury, à quelques "
            "kilomètres de Salisbury, après contact avec un flacon résiduel. Dawn Sturgess meurt "
            "le 8 juillet ; l'enquête publique britannique conclut à la responsabilité morale "
            "directe de Poutine."
        ),
        "occurred_at": "2018-06-30",
        "country": "Royaume-Uni",
        "lat": 51.168,
        "lon": -1.78,
        "domain": "AGENT_COVERT",
        "method": "EMPOISONNEMENT",
        "zone": "nato_eu",
        "dead": 1,
        "wounded": 1,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'GRU (contamination résiduelle Novitchok)',
        "treaties": ["Convention sur l'interdiction des armes chimiques (OIAC)"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2018 Amesbury poisonings",
                "url": "https://en.wikipedia.org/wiki/2018_Amesbury_poisonings",
            }
        ],
    },
    {
        "id": "bucha-2022",
        "title": "Massacre de Boutcha (occupation russe de la banlieue de Kiev)",
        "description": (
            "Pendant l'occupation russe du nord de Kiev, environ 458 civils sont tués à Boutcha "
            "selon les autorités ukrainiennes (73 à 178 selon le HCDH). Les images d'exécutions "
            "sommaires provoquent une vague d'indignation mondiale et des enquêtes de la CPI."
        ),
        "occurred_at": "2022-03-05",
        "country": "Ukraine",
        "lat": 50.546,
        "lon": 30.223,
        "domain": "MILITAIRE",
        "method": "ATTAQUE_CIVILS",
        "zone": "conflict",
        "dead": 458,
        "wounded": 0,
        "critical_damage": False,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Forces terrestres russes (64e brigade de fusiliers motorisés)',
        "treaties": ['Conventions de Genève (crimes de guerre)'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Bucha massacre",
                "url": "https://en.wikipedia.org/wiki/Bucha_massacre",
            }
        ],
    },
    {
        "id": "rail-germany-2022",
        "title": "Sabotage des câbles de la Deutsche Bahn dans le nord de l'Allemagne",
        "description": (
            "Coupures simultanées de câbles de signalisation ferroviaire près de Berlin et "
            "Dortmund : le trafic de la Deutsche Bahn est paralysé pendant des heures, le "
            "procureur fédéral ouvre une enquête. L'hypothèse russe est évoquée mais reste non "
            "établie."
        ),
        "occurred_at": "2022-10-08",
        "country": "Allemagne",
        "lat": 52.37,
        "lon": 9.73,
        "domain": "MARITIME_INFRA",
        "method": "SABOTAGE_FERROVIAIRE",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "dispute",
        "actor": 'Saboteurs présumés liés aux services russes',
        "treaties": ['Sécurité des corridors TEN-T', 'Souveraineté allemande'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "October 2022 German railway attack",
                "url": "https://en.wikipedia.org/wiki/October_2022_German_railway_attack",
            },
            {
                "publisher": "Euronews",
                "title": "Sabotage disrupts train travel in northern Germany",
                "url": "https://www.euronews.com/2022/10/08/sabotage-disrupts-train-travel-in-northern-germany",
            },
        ],
    },
    {
        "id": "kyivstar-2023",
        "title": "Cyberattaque destructrice contre Kyivstar (opérateur mobile ukrainien)",
        "description": (
            "Le SBU attribue au Sandworm (GRU unité 74455) la destruction de données chez "
            "Kyivstar : plus de 24 millions d'abonnés privés de réseau, service téléphonique "
            "d'urgence interrompu. Première attaque wiper de l'histoire contre un réseau de "
            "télécoms ukrainien."
        ),
        "occurred_at": "2023-12-12",
        "country": "Ukraine",
        "lat": 50.45,
        "lon": 30.52,
        "domain": "CYBER",
        "method": "SABOTAGE_WIPER",
        "zone": "conflict",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Sandworm (GRU, unité 74455)',
        "treaties": ['Conventions de Genève (protection des civils)', 'Manuel de Tallinn 2.0'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "2023 Kyivstar cyberattack",
                "url": "https://en.wikipedia.org/wiki/2023_Kyivstar_cyberattack",
            }
        ],
    },
    {
        "id": "london-arson-2024",
        "title": "Incendie criminel d'un entrepôt à Londres (soutien à l'Ukraine)",
        "description": (
            "Un entrepôt londonien appartenant à un homme d'affaires ukrainien, utilisé pour "
            "approvisionner l'Ukraine, est incendié le 20 mars 2024. L'enquête relie le feu au "
            "réseau Wagner/BPM Intelligence ; cinq hommes sont accusés au Royaume-Uni en 2025."
        ),
        "occurred_at": "2024-03-20",
        "country": "Royaume-Uni",
        "lat": 51.5,
        "lon": 0.05,
        "domain": "AGENT_COVERT",
        "method": "INCENDIE_CRIMINEL",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "faisceau_d_indices",
        "actor": 'Réseau de sabotage recruté par le GRU',
        "treaties": ['Souveraineté britannique', 'Convention de Vienne (relations diplomatiques)'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Russian sabotage operations in Europe",
                "url": "https://en.wikipedia.org/wiki/Russian_sabotage_operations_in_Europe",
            }
        ],
    },
    {
        "id": "ikea-vilnius-2024",
        "title": "Incendie criminel du magasin IKEA de Vilnius",
        "description": (
            "Le 8 mai 2024, un incendie criminel ravage le magasin IKEA de Vilnius (Lithuanie). "
            "Le feu est rattaché au même réseau de sabotage que l'incendie de Marywilska 44 à "
            "Varsovie, attribué aux services russes par les autorités polonaises et lituaniennes."
        ),
        "occurred_at": "2024-05-08",
        "country": "Lituanie",
        "lat": 54.687,
        "lon": 25.28,
        "domain": "AGENT_COVERT",
        "method": "INCENDIE_CRIMINEL",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "faisceau_d_indices",
        "actor": 'Cellule de sabotage recrutée par les services russes',
        "treaties": ['Souveraineté lituanienne', "Sécurité de l'UE"],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Russian sabotage operations in Europe",
                "url": "https://en.wikipedia.org/wiki/Russian_sabotage_operations_in_Europe",
            }
        ],
    },
    {
        "id": "marywilska-2024",
        "title": "Incendie criminel du centre commercial Marywilska 44 à Varsovie",
        "description": (
            "Le 12 mai 2024, un incendie ravage le plus grand centre commercial d'Europe de l'Est, "
            "détenant 1 400 magasins. En mai 2025, le Premier ministre polonais Donald Tusk accuse "
            "officiellement les services russes : des complices polonais recrutés par la Russie "
            "sont inculpés."
        ),
        "occurred_at": "2024-05-12",
        "country": "Pologne",
        "lat": 52.373,
        "lon": 20.973,
        "domain": "AGENT_COVERT",
        "method": "INCENDIE_CRIMINEL",
        "zone": "nato_eu",
        "dead": 0,
        "wounded": 0,
        "critical_damage": True,
        "escalations": [],
        "attribution": "officiel",
        "actor": 'Réseau de sabotage lié aux services russes',
        "treaties": ['Souveraineté polonaise'],
        "sources": [
            {
                "publisher": "Wikipedia",
                "title": "Marywilska 44",
                "url": "https://en.wikipedia.org/wiki/Marywilska_44",
            },
            {
                "publisher": "Associated Press",
                "title": "Poland blames Russian services for fire at Warsaw shopping center",
                "url": "https://apnews.com/article/poland-russia-420187f5755036f6f61c65122c11348f",
            },
        ],
    },
]
