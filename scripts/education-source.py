"""Writes the foundational education packages in education/. Facts here are common knowledge, written for MindBot
and released under CC0-1.0. Run: python3 scripts/education-source.py && node scripts/education-manifest.ts"""
import json, os

def pkg(id, title, domain, facts, deps=(), meanings=()):
    return {"format": "mindbot-education", "version": 1, "id": id, "release": "1.0.0", "title": title, "domain": domain,
            "licence": "CC0-1.0", "provenance": {"author": "MindBot project", "sources": ["Common knowledge, written for MindBot"]},
            "dependencies": [{"id": d, "range": "^1.0.0"} for d in deps], "facts": facts,
            **({"meanings": list(meanings)} if meanings else {})}

def F(rows):
    out, seen = [], {}
    for rel, *args in rows:
        neg = rel.startswith("not ")
        rel = rel[4:] if neg else rel
        base = (rel + "-" + "-".join(args))[:60]
        n = seen.get(base, 0); seen[base] = n + 1
        row = {"id": base if n == 0 else f"{base}-{n}", "atom": {"relation": rel, "args": list(args)}}
        if neg: row["negative"] = True
        out.append(row)
    return out

days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
months = [("january", 31), ("february", 28), ("march", 31), ("april", 30), ("may", 31), ("june", 30), ("july", 31),
          ("august", 31), ("september", 30), ("october", 31), ("november", 30), ("december", 31)]
time = [("member", d, "day-of-week") for d in days] + [("next-day", days[i], days[(i + 1) % 7]) for i in range(7)]
time += [("member", m, "month") for m, _ in months] + [("next-month", months[i][0], months[(i + 1) % 12][0]) for i in range(12)]
time += [("days-in-month", m, str(n)) for m, n in months] + [("days-in-month-leap-year", "february", "29")]
time += [("unit-size", "minute", "second", "60"), ("unit-size", "hour", "minute", "60"), ("unit-size", "day", "hour", "24"),
         ("unit-size", "week", "day", "7"), ("unit-size", "year", "month", "12"), ("unit-size", "common-year", "day", "365"),
         ("unit-size", "leap-year", "day", "366"), ("unit-size", "decade", "year", "10"), ("unit-size", "century", "year", "100")]
for s, ms in [("winter", ("december", "january", "february")), ("spring", ("march", "april", "may")),
              ("summer", ("june", "july", "august")), ("autumn", ("september", "october", "november"))]:
    time += [("season-month-northern", s, m) for m in ms]
time += [("member", s, "season") for s in ("winter", "spring", "summer", "autumn")]

primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47]
maths = [("member", str(n), "even" if n % 2 == 0 else "odd") for n in range(0, 21)]
maths += [("member", str(p), "prime") for p in primes] + [("not member", str(n), "prime") for n in (0, 1, 4, 6, 8, 9)]
maths += [("sides", s, str(n)) for s, n in [("triangle", 3), ("square", 4), ("rectangle", 4), ("pentagon", 5), ("hexagon", 6), ("octagon", 8)]]
maths += [("subclass", "square", "rectangle"), ("subclass", "rectangle", "quadrilateral"), ("subclass", "quadrilateral", "polygon"),
          ("subclass", "triangle", "polygon"), ("angle-sum-degrees", "triangle", "180"), ("angle-sum-degrees", "quadrilateral", "360"),
          ("commutative", "addition"), ("commutative", "multiplication"), ("not commutative", "subtraction"), ("not commutative", "division"),
          ("associative", "addition"), ("associative", "multiplication"), ("identity-element", "addition", "0"),
          ("identity-element", "multiplication", "1"), ("inverse-of", "subtraction", "addition"), ("inverse-of", "division", "multiplication"),
          ("undefined", "division-by-zero"), ("unit-size", "kilometre", "metre", "1000"), ("unit-size", "metre", "centimetre", "100"),
          ("unit-size", "centimetre", "millimetre", "10"), ("unit-size", "kilogram", "gram", "1000"), ("unit-size", "litre", "millilitre", "1000"),
          ("percent-means-per", "100")]

planets = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]
science = [("member", p, "planet") for p in planets] + [("orbit-order-from-sun", p, str(i + 1)) for i, p in enumerate(planets)]
science += [("member", "sun", "star"), ("member", "moon", "natural-satellite"), ("orbits", "earth", "sun"), ("orbits", "moon", "earth"),
            ("largest-planet", "jupiter"), ("member", "solid", "state-of-matter"), ("member", "liquid", "state-of-matter"),
            ("member", "gas", "state-of-matter"), ("freezes-at-celsius-sea-level", "water", "0"), ("boils-at-celsius-sea-level", "water", "100"),
            ("subclass", "mammal", "animal"), ("subclass", "bird", "animal"), ("subclass", "fish", "animal"), ("subclass", "reptile", "animal"),
            ("subclass", "insect", "animal"), ("member", "whale", "mammal"), ("member", "bat", "mammal"), ("member", "dog", "mammal"),
            ("member", "penguin", "bird"), ("member", "eagle", "bird"), ("member", "shark", "fish"), ("member", "snake", "reptile"),
            ("member", "bee", "insect"), ("flies", "eagle"), ("flies", "bat"), ("not flies", "penguin"), ("not member", "whale", "fish"),
            ("legs", "insect", "6"), ("produces", "plant", "oxygen"), ("needs", "plant", "sunlight"), ("needs", "plant", "water"),
            ("breathes-in", "human", "oxygen"), ("breathes-out", "human", "carbon-dioxide"), ("chemical-formula", "water", "h2o"),
            ("pulls-down", "gravity", "object")]
v = lambda n: {"kind": "variable", "name": n}
rel = lambda name, *vals: {"kind": "relation", "name": name, "roles": [{"name": f"arg{i + 1}", "value": x} for i, x in enumerate(vals)]}
def law(cls, premise, conclusion):
    return {"version": 1, "proposition": {"kind": "statement", "polarity": "positive", "modality": "reported", "scope": "science",
            "content": {"kind": "quantified", "quantifier": "all", "variable": "x", "domain": {"kind": "class", "id": cls},
                        "body": {"kind": "conditional", "premise": rel(premise, v("x")), "conclusion": rel(conclusion, v("x"))}}}}
science_laws = [{"id": "law-mammals-breathe-air", "meaning": law("animal", "mammal", "breathes-air")},
                {"id": "law-birds-lay-eggs", "meaning": law("animal", "bird", "lays-eggs")}]

capitals = [("canada", "ottawa", "north-america"), ("united-states", "washington-dc", "north-america"), ("mexico", "mexico-city", "north-america"),
            ("brazil", "brasilia", "south-america"), ("argentina", "buenos-aires", "south-america"), ("united-kingdom", "london", "europe"),
            ("france", "paris", "europe"), ("germany", "berlin", "europe"), ("italy", "rome", "europe"), ("spain", "madrid", "europe"),
            ("egypt", "cairo", "africa"), ("nigeria", "abuja", "africa"), ("kenya", "nairobi", "africa"), ("ghana", "accra", "africa"),
            ("india", "new-delhi", "asia"), ("bangladesh", "dhaka", "asia"), ("china", "beijing", "asia"), ("japan", "tokyo", "asia"),
            ("pakistan", "islamabad", "asia"), ("australia", "canberra", "oceania"), ("new-zealand", "wellington", "oceania")]
continents = ["africa", "antarctica", "asia", "europe", "north-america", "oceania", "south-america"]
oceans = ["pacific", "atlantic", "indian", "southern", "arctic"]
geo = [("member", c, "continent") for c in continents] + [("member", o, "ocean") for o in oceans] + [("largest-ocean", "pacific")]
for country, capital, cont in capitals:
    geo += [("member", country, "country"), ("capital-of", capital, country), ("located-in", country, cont)]
geo += [("rises-in", "sun", "east"), ("sets-in", "sun", "west"), ("member", "north", "direction"), ("member", "south", "direction"),
        ("member", "east", "direction"), ("member", "west", "direction"), ("opposite", "north", "south"), ("opposite", "east", "west")]

computing = [("unit-size", "byte", "bit", "8"), ("unit-size", "kilobyte", "byte", "1000"), ("unit-size", "kibibyte", "byte", "1024"),
             ("unit-size", "megabyte", "kilobyte", "1000"), ("unit-size", "gigabyte", "megabyte", "1000"),
             ("binary-digit", "0"), ("binary-digit", "1"), ("member", "cpu", "hardware"), ("member", "memory", "hardware"),
             ("member", "storage", "hardware"), ("member", "keyboard", "input-device"), ("member", "mouse", "input-device"),
             ("member", "screen", "output-device"), ("member", "printer", "output-device"), ("subclass", "input-device", "hardware"),
             ("subclass", "output-device", "hardware"), ("member", "linux", "operating-system"), ("member", "windows", "operating-system"),
             ("member", "macos", "operating-system"), ("member", "android", "operating-system"), ("subclass", "operating-system", "software"),
             ("member", "pdf", "file-format"), ("member", "csv", "file-format"), ("member", "json", "file-format"), ("member", "html", "file-format"),
             ("holds", "csv", "table"), ("holds", "json", "structured-data"), ("holds", "html", "web-page"), ("holds", "pdf", "document"),
             ("loses-contents-when-off", "memory"), ("not loses-contents-when-off", "storage")]

logic = [("member", "modus-ponens", "valid-form"), ("member", "modus-tollens", "valid-form"), ("member", "hypothetical-syllogism", "valid-form"),
         ("member", "disjunctive-syllogism", "valid-form"), ("member", "affirming-the-consequent", "invalid-form"),
         ("member", "denying-the-antecedent", "invalid-form"), ("member", "circular-reasoning", "fallacy"),
         ("member", "appeal-to-popularity", "fallacy"), ("not member", "modus-ponens", "invalid-form"),
         ("member", "and", "connective"), ("member", "or", "connective"), ("member", "not", "connective"), ("member", "if-then", "connective"),
         ("needs-all-true", "and"), ("needs-one-true", "or"), ("true-only-when-false", "not"), ("cannot-both-be-true", "contradiction")]

common = [("member", "fire", "hot-thing"), ("member", "ice", "cold-thing"), ("needs", "human", "water"), ("needs", "human", "food"),
          ("needs", "human", "sleep"), ("follows", "night", "day"), ("follows", "day", "night"), ("falls-when-dropped", "object"),
          ("member", "knife", "sharp-thing"), ("used-for", "umbrella", "rain"), ("used-for", "key", "lock"), ("used-for", "clock", "telling-time"),
          ("wet", "water"), ("not alive", "rock"), ("alive", "tree"), ("grows", "child"), ("melts-when-warm", "ice"),
          ("cannot-be-in-two-places-at-once", "person"), ("older-than-child", "parent")]

os.makedirs("education", exist_ok=True)
packages = [
    pkg("foundations-maths", "Numbers, shapes and measures", "maths", F(maths)),
    pkg("foundations-time", "Days, months, seasons and units of time", "time", F(time)),
    pkg("foundations-logic", "Valid forms, fallacies and connectives", "logic", F(logic)),
    pkg("foundations-science", "Planets, matter and living things", "science", F(science), ["foundations-maths"], science_laws),
    pkg("foundations-geography", "Continents, oceans, countries and capitals", "geography", F(geo)),
    pkg("foundations-computing", "Hardware, software, data and units", "computing", F(computing), ["foundations-maths"]),
    pkg("foundations-common-sense", "Everyday knowledge", "common-sense", F(common)),
]
for p in packages:
    with open(f"education/{p['id']}.json", "w") as f: json.dump(p, f, indent=1); f.write("\n")
print(sum(len(p["facts"]) for p in packages), "facts in", len(packages), "packages")
