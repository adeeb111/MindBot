"""Writes the foundational education packages in education/. Facts here are common knowledge, written for MindBot
and released under CC0-1.0. Run: python3 scripts/education-source.py && npm run education:manifest
Release 1.1.0 adds school-level depth to each subject (new rows are added after the first release's rows, so the
older fact ids stay the same) and an eighth package, foundations-english, with English lessons.
Patch releases fix facts. A fixed fact may get a new id, because ids come from the fact's words:
  maths 1.1.1: the perimeter of a rectangle is written so it cannot be read as 2 times length, plus width.
  science 1.1.1: Newton's first law says a net force.
  logic 1.1.1: the De Morgan facts no longer share the slug not-p-or-q with "if p then q is not-p-or-q". They read
    not-both-p-and-q and not-either-p-or-q, so no false equivalence can be drawn through them.
  common-sense 1.1.1: an umbrella is used for keeping off rain and a key for opening locks; the key on a keyboard is
    keyboard-key, so one slug does not name two things.
  time 1.1.1: pm means after-midday, so the slug is not a second spelling of afternoon (a part of the day).
  english 1.0.1: soup is eaten with a spoon, everything else with a fork (no more meat with a spoon).
Releases that add facts within 1.1 (each package stays under the 480-fact limit):
  maths 1.1.2: squares and square roots to 20, cubes of 11 and 12, factorials to 6, 496 is perfect.
  science 1.1.2: fourteen more elements with their symbols and atomic numbers.
  geography 1.1.1: eight more countries with their capitals and continents.
New packages:
  documents 1.0.0: kinds of everyday documents, what each holds, short forms, opposites, uses and plain meanings
    (Canada first, Bangladesh where it differs); written for PDFBrick and the other apps' Ask.
  money 1.0.0: money words (compounding, ACB, contribution room, lakh and crore), registered accounts, tax slips,
    currencies, and kinds of shop (no shop names); LifeThrift's part.
    Figures that change by year are not facts here: src/money-rules.json keeps them with their year and source."""
import json, os

def pkg(id, title, domain, facts, deps=(), meanings=(), release="1.1.0", language=()):
    return {"format": "mindbot-education", "version": 1, "id": id, "release": release, "title": title, "domain": domain,
            "licence": "CC0-1.0", "provenance": {"author": "MindBot project", "sources": ["Common knowledge, written for MindBot"]},
            "dependencies": [{"id": d, "range": "^1.0.0"} for d in deps], "facts": facts,
            **({"meanings": list(meanings)} if meanings else {}), **({"language": list(language)} if language else {})}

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
          ("member", "knife", "sharp-thing"), ("used-for", "umbrella", "keeping-off-rain"), ("used-for", "key", "opening-locks"), ("used-for", "clock", "telling-time"),
          ("wet", "water"), ("not alive", "rock"), ("alive", "tree"), ("grows", "child"), ("melts-when-warm", "ice"),
          ("cannot-be-in-two-places-at-once", "person"), ("older-than-child", "parent")]

# ----------------------------------------------------------------------------------------------------------------
# Release 1.1.0: school-level depth. Every number below is computed or a fixed definition, checked by hand.

# Maths: numbers to 100, tables, powers, fractions, shapes, solids, measures and rules of arithmetic.
maths += [("member", str(n), "even" if n % 2 == 0 else "odd") for n in range(21, 51)]
maths += [("member", str(p), "prime") for p in (53, 59, 61, 67, 71, 73, 79, 83, 89, 97)]
maths += [("not member", str(n), "prime") for n in (10, 12, 14, 15, 16, 18, 20, 21, 25, 27, 33, 49, 51, 57, 91)]
maths += [("times", str(a), str(b), str(a * b)) for a in range(2, 13) for b in range(a, 13)]
maths += [("squared", str(n), str(n * n)) for n in range(1, 16)] + [("square-root", str(n * n), str(n)) for n in range(1, 13)]
maths += [("cubed", str(n), str(n ** 3)) for n in range(1, 11)]
maths += [("sides", s, str(n)) for s, n in [("heptagon", 7), ("nonagon", 9), ("decagon", 10), ("dodecagon", 12)]]
maths += [("angle-sum-degrees", s, str((n - 2) * 180)) for s, n in [("pentagon", 5), ("hexagon", 6), ("heptagon", 7), ("octagon", 8), ("decagon", 10)]]
maths += [("interior-angle-degrees", s, str((n - 2) * 180 // n)) for s, n in
          [("equilateral-triangle", 3), ("square", 4), ("regular-pentagon", 5), ("regular-hexagon", 6), ("regular-octagon", 8)]]
maths += [("angle-degrees", "right-angle", "90"), ("angle-degrees", "straight-angle", "180"), ("angle-degrees", "full-turn", "360"),
          ("less-than-degrees", "acute-angle", "90"), ("between-degrees", "obtuse-angle", "90", "180"),
          ("between-degrees", "reflex-angle", "180", "360")]
maths += [("subclass", t, "triangle") for t in ("equilateral-triangle", "isosceles-triangle", "scalene-triangle", "right-triangle")]
maths += [("equal-sides", "equilateral-triangle", "3"), ("equal-sides", "scalene-triangle", "0"), ("has-a-right-angle", "right-triangle"),
          ("applies-to", "pythagorean-theorem", "right-triangle"), ("states", "pythagorean-theorem", "a-squared-plus-b-squared-equals-c-squared")]
maths += [("pythagorean-triple", *map(str, t)) for t in ((3, 4, 5), (5, 12, 13), (6, 8, 10), (8, 15, 17))]
maths += [("subclass", "parallelogram", "quadrilateral"), ("subclass", "rectangle", "parallelogram"), ("subclass", "rhombus", "parallelogram"),
          ("subclass", "square", "rhombus"), ("subclass", "kite", "quadrilateral")]
maths += [("member", p, "circle-part") for p in ("radius", "diameter", "circumference", "chord", "arc")]
maths += [("ratio", "diameter", "radius", "2"), ("ratio", "circumference", "diameter", "pi"), ("approximately", "pi", "3.14159"),
          ("member", "pi", "irrational-number"), ("member", "square-root-of-2", "irrational-number"), ("not member", "pi", "rational-number")]
for solid, faces, edges, vertices in [("cube", 6, 12, 8), ("cuboid", 6, 12, 8), ("tetrahedron", 4, 6, 4), ("square-based-pyramid", 5, 8, 5),
                                      ("triangular-prism", 5, 9, 6), ("octahedron", 8, 12, 6), ("dodecahedron", 12, 30, 20), ("icosahedron", 20, 30, 12)]:
    maths += [("member", solid, "polyhedron"), ("faces", solid, str(faces)), ("edges", solid, str(edges)), ("vertices", solid, str(vertices))]
maths += [("member", s, "solid-shape") for s in ("sphere", "cylinder", "cone")]
maths += [("equals-for-every-polyhedron-without-holes", "faces-minus-edges-plus-vertices", "2")]
maths += [("area-formula", "rectangle", "length-times-width"), ("area-formula", "square", "side-squared"),
          ("area-formula", "triangle", "half-base-times-height"), ("area-formula", "parallelogram", "base-times-height"),
          ("area-formula", "circle", "pi-times-radius-squared"), ("perimeter-formula", "square", "4-times-side"),
          ("perimeter-formula", "rectangle", "2-times-the-sum-of-length-and-width"), ("perimeter-formula", "circle", "2-times-pi-times-radius"),
          ("volume-formula", "cube", "side-cubed"), ("volume-formula", "cuboid", "length-times-width-times-height"),
          ("volume-formula", "cylinder", "pi-times-radius-squared-times-height")]
maths += [("decimal-of-fraction", f, d) for f, d in [("1/2", "0.5"), ("1/4", "0.25"), ("3/4", "0.75"), ("1/5", "0.2"), ("2/5", "0.4"),
                                                      ("1/8", "0.125"), ("1/10", "0.1"), ("1/100", "0.01")]]
maths += [("percent-of-fraction", f, p) for f, p in [("1/2", "50"), ("1/4", "25"), ("3/4", "75"), ("1/5", "20"), ("1/10", "10"), ("1/100", "1")]]
maths += [("unit-size", big, small, n) for big, small, n in [
    ("metre", "millimetre", "1000"), ("tonne", "kilogram", "1000"), ("gram", "milligram", "1000"), ("litre", "centilitre", "100"),
    ("square-metre", "square-centimetre", "10000"), ("hectare", "square-metre", "10000"), ("square-kilometre", "hectare", "100"),
    ("cubic-metre", "litre", "1000"), ("litre", "cubic-centimetre", "1000"), ("millilitre", "cubic-centimetre", "1"),
    ("foot", "inch", "12"), ("yard", "foot", "3"), ("mile", "yard", "1760"), ("pound", "ounce", "16"),
    ("inch", "centimetre", "2.54"), ("mile", "kilometre", "1.609344"), ("pound", "kilogram", "0.45359237")]]
maths += [("number-name-value", w, n) for w, n in [("dozen", "12"), ("score", "20"), ("hundred", "100"), ("thousand", "1000"),
                                                    ("million", "1000000"), ("billion", "1000000000")]]
maths += [("roman-numeral-value", r, n) for r, n in [("I", "1"), ("V", "5"), ("X", "10"), ("L", "50"), ("C", "100"), ("D", "500"), ("M", "1000")]]
maths += [("distributive", "multiplication", "addition"), ("absorbing-element", "multiplication", "0"), ("smallest-prime", "2"),
          ("only-even-prime", "2"), ("prime-count-below", "100", "25"), ("member", "6", "perfect-number"), ("member", "28", "perfect-number"),
          ("neither-positive-nor-negative", "0")]
maths += [("evaluated-before", a, b) for a, b in [("brackets", "exponents"), ("exponents", "multiplication"), ("exponents", "division"),
                                                  ("multiplication", "addition"), ("multiplication", "subtraction"),
                                                  ("division", "addition"), ("division", "subtraction")]]
maths += [("same-precedence", "multiplication", "division"), ("same-precedence", "addition", "subtraction")]
maths += [("member", "mean", "average"), ("member", "median", "average"), ("member", "mode", "average"), ("measure-of", "range", "spread")]
maths += [("sign-of-product", "positive", "positive", "positive"), ("sign-of-product", "positive", "negative", "negative"),
          ("sign-of-product", "negative", "negative", "positive")]

# Time: weekdays, numbering, quarters, both hemispheres, longer units, leap years, clocks and parts of the day.
time += [("member", d, "weekday") for d in days[:5]] + [("member", d, "weekend-day") for d in days[5:]]
time += [("iso-weekday-number", d, str(i + 1)) for i, d in enumerate(days)]
time += [("previous-day", days[(i + 1) % 7], days[i]) for i in range(7)]
time += [("month-number", m, str(i + 1)) for i, (m, _) in enumerate(months)]
time += [("previous-month", months[(i + 1) % 12][0], months[i][0]) for i in range(12)]
time += [("in-quarter", m, "q" + str(i // 3 + 1)) for i, (m, _) in enumerate(months)] + [("member", q, "quarter-of-year") for q in ("q1", "q2", "q3", "q4")]
time += [("member", m, "month-with-31-days") for m, n in months if n == 31] + [("member", m, "month-with-30-days") for m, n in months if n == 30]
for s, ms in [("summer", ("december", "january", "february")), ("autumn", ("march", "april", "may")),
              ("winter", ("june", "july", "august")), ("spring", ("september", "october", "november"))]:
    time += [("season-month-southern", s, m) for m in ms]
time += [("unit-size", big, small, n) for big, small, n in [
    ("millennium", "year", "1000"), ("millennium", "century", "10"), ("century", "decade", "10"), ("fortnight", "day", "14"),
    ("second", "millisecond", "1000"), ("hour", "second", "3600"), ("day", "minute", "1440"), ("day", "second", "86400"),
    ("week", "hour", "168"), ("common-year", "hour", "8760"), ("leap-year", "hour", "8784"),
    ("half-hour", "minute", "30"), ("quarter-hour", "minute", "15")]]
time += [("weeks-and-days", "common-year", "52", "1"), ("weeks-and-days", "leap-year", "52", "2")]
time += [("leap-year-rule", "divisible-by-4-but-centuries-only-if-divisible-by-400")]
time += [("is-leap-year", y) for y in ("1996", "2000", "2004", "2020", "2024", "2028")] + [("not is-leap-year", y) for y in ("1900", "2023", "2025", "2100")]
time += [("hours-on-clock-face", "12"), ("same-time", "noon", "12:00"), ("same-time", "midnight", "00:00"),
         ("means", "am", "before-midday"), ("means", "pm", "after-midday")]
time += [("twenty-four-hour-time", f"{h}pm", f"{h + 12}:00") for h in range(1, 12)]
time += [("first-month", "january"), ("last-month", "december"), ("first-iso-weekday", "monday")]
time += [("member", p, "part-of-day") for p in ("morning", "afternoon", "evening", "night")]
time += [("comes-before", "morning", "afternoon"), ("comes-before", "afternoon", "evening"), ("comes-before", "evening", "night")]
time += [("relative-day", "yesterday", "-1"), ("relative-day", "today", "0"), ("relative-day", "tomorrow", "1")]
time += [("month-of", "march-equinox", "march"), ("month-of", "june-solstice", "june"), ("month-of", "september-equinox", "september"),
         ("month-of", "december-solstice", "december"), ("longest-day-northern", "june-solstice"), ("shortest-day-northern", "december-solstice"),
         ("longest-day-southern", "december-solstice"), ("shortest-day-southern", "june-solstice")]
time += [("member", "utc", "time-standard"), ("approximate-days", "lunar-month", "29.5")]

# Science: the solar system, matter, elements, forces and energy, light and sound, cells, the body, living things,
# the Earth and its air. The element called mercury is "mercury-element" so it is not the planet.
science += [("member", p, "rocky-planet") for p in planets[:4]] + [("member", p, "gas-giant") for p in ("jupiter", "saturn")]
science += [("member", p, "ice-giant") for p in ("uranus", "neptune")]
science += [("moon-count", p, n) for p, n in [("mercury", "0"), ("venus", "0"), ("earth", "1"), ("mars", "2")]]
science += [("smallest-planet", "mercury"), ("closest-planet-to-sun", "mercury"), ("farthest-planet-from-sun", "neptune"),
            ("hottest-planet", "venus"), ("known-as", "mars", "red-planet"), ("has-prominent-rings", "saturn"),
            ("member", "pluto", "dwarf-planet"), ("member", "ceres", "dwarf-planet"), ("not member", "pluto", "planet"),
            ("located-between", "asteroid-belt", "mars", "jupiter"), ("centre-of", "sun", "solar-system"), ("member", "milky-way", "galaxy"),
            ("located-in", "solar-system", "milky-way"), ("closest-star-to-earth", "sun"), ("produces-own-light", "sun"),
            ("not produces-own-light", "moon"), ("reflects-light-of", "moon", "sun"), ("astronomical-unit-km", "149597870.7"),
            ("speed-km-per-second", "light-in-vacuum", "299792.458"), ("approximate-minutes", "sunlight-to-reach-earth", "8"),
            ("approximate-days", "earth-orbit-of-sun", "365.25"), ("approximate-hours", "earth-rotation", "24"),
            ("caused-by", "day-and-night", "earth-rotation"), ("caused-by", "seasons", "tilt-of-earth-axis"),
            ("mainly-caused-by", "ocean-tides", "moon-gravity"), ("happens-when", "solar-eclipse", "moon-between-sun-and-earth"),
            ("happens-when", "lunar-eclipse", "earth-between-sun-and-moon")]
science += [("member", p, "moon-phase") for p in ("new-moon", "waxing-crescent", "first-quarter", "waxing-gibbous", "full-moon",
                                                  "waning-gibbous", "last-quarter", "waning-crescent")]
science += [("member", "plasma", "state-of-matter")]
science += [("change-of-state", name, a, b) for name, a, b in [("melting", "solid", "liquid"), ("freezing", "liquid", "solid"),
            ("evaporation", "liquid", "gas"), ("condensation", "gas", "liquid"), ("sublimation", "solid", "gas"), ("deposition", "gas", "solid")]]
science += [("has-fixed-shape", "solid"), ("not has-fixed-shape", "liquid"), ("not has-fixed-shape", "gas"),
            ("has-fixed-volume", "solid"), ("has-fixed-volume", "liquid"), ("not has-fixed-volume", "gas")]
science += [("freezes-at-fahrenheit-sea-level", "water", "32"), ("boils-at-fahrenheit-sea-level", "water", "212"),
            ("freezes-at-kelvin-sea-level", "water", "273.15"), ("absolute-zero-celsius", "-273.15"), ("absolute-zero-kelvin", "0"),
            ("floats-on", "ice", "water"), ("approximate-density-g-per-cm3", "water", "1"), ("approximate-normal-celsius", "human-body", "37"),
            ("approximate-percent-of-air", "nitrogen", "78"), ("approximate-percent-of-air", "oxygen", "21")]
elements = [("hydrogen", "H", 1), ("helium", "He", 2), ("carbon", "C", 6), ("nitrogen", "N", 7), ("oxygen", "O", 8), ("neon", "Ne", 10),
            ("sodium", "Na", 11), ("magnesium", "Mg", 12), ("aluminium", "Al", 13), ("silicon", "Si", 14), ("phosphorus", "P", 15),
            ("sulfur", "S", 16), ("chlorine", "Cl", 17), ("argon", "Ar", 18), ("potassium", "K", 19), ("calcium", "Ca", 20), ("iron", "Fe", 26),
            ("copper", "Cu", 29), ("silver", "Ag", 47), ("gold", "Au", 79), ("mercury-element", "Hg", 80), ("lead", "Pb", 82)]
for name, symbol, number in elements:
    science += [("chemical-symbol", name, symbol), ("atomic-number", name, str(number))]
science += [("member", e, "metal") for e in ("sodium", "magnesium", "aluminium", "potassium", "calcium", "iron", "copper", "silver", "gold", "mercury-element", "lead")]
science += [("member", e, "non-metal") for e in ("hydrogen", "helium", "carbon", "nitrogen", "oxygen", "neon", "phosphorus", "sulfur", "chlorine", "argon")]
science += [("member", "silicon", "metalloid")] + [("member", e, "noble-gas") for e in ("helium", "neon", "argon")]
science += [("state-at-room-temperature", "mercury-element", "liquid")]
science += [("state-at-room-temperature", e, "gas") for e in ("hydrogen", "helium", "nitrogen", "oxygen", "neon", "chlorine", "argon")]
science += [("chemical-formula", c, f) for c, f in [("carbon-dioxide", "co2"), ("sodium-chloride", "nacl"), ("methane", "ch4"),
                                                    ("ammonia", "nh3"), ("oxygen-gas", "o2"), ("glucose", "c6h12o6")]]
science += [("common-name", "sodium-chloride", "table-salt"), ("ph", "pure-water", "7"), ("ph-below", "acid", "7"), ("ph-above", "base", "7"),
            ("member", "vinegar", "acid"), ("member", "lemon-juice", "acid")]
science += [("si-unit", q, u) for q, u in [("length", "metre"), ("mass", "kilogram"), ("time", "second"), ("electric-current", "ampere"),
            ("temperature", "kelvin"), ("amount-of-substance", "mole"), ("luminous-intensity", "candela"), ("force", "newton"),
            ("energy", "joule"), ("power", "watt"), ("voltage", "volt"), ("resistance", "ohm"), ("frequency", "hertz"), ("pressure", "pascal"),
            ("electric-charge", "coulomb")]]
science += [("member", u, "si-base-unit") for u in ("metre", "kilogram", "second", "ampere", "kelvin", "mole", "candela")]
science += [("approximate-acceleration-m-per-s2", "gravity-at-earth-surface", "9.8")]
science += [("formula", q, f) for q, f in [("speed", "distance-divided-by-time"), ("force", "mass-times-acceleration"),
            ("density", "mass-divided-by-volume"), ("voltage", "current-times-resistance"), ("electric-power", "voltage-times-current"),
            ("weight", "mass-times-gravitational-field-strength"), ("work", "force-times-distance"), ("momentum", "mass-times-velocity"),
            ("pressure", "force-divided-by-area")]]
science += [("states", "newtons-first-law", "an-object-keeps-its-motion-unless-a-net-force-acts-on-it"),
            ("states", "newtons-second-law", "force-equals-mass-times-acceleration"),
            ("states", "newtons-third-law", "every-action-has-an-equal-and-opposite-reaction"),
            ("states", "conservation-of-energy", "energy-is-not-created-or-destroyed-only-changed"),
            ("states", "conservation-of-mass", "mass-is-not-created-or-destroyed-in-a-chemical-reaction")]
science += [("member", e, "form-of-energy") for e in ("kinetic", "potential", "thermal", "chemical", "electrical", "light", "sound", "nuclear")]
science += [("member", e, "renewable-energy-source") for e in ("solar", "wind", "hydroelectric", "geothermal", "tidal")]
science += [("member", e, "fossil-fuel") for e in ("coal", "oil", "natural-gas")] + [("not member", "coal", "renewable-energy-source")]
science += [("travels-faster-than", "light", "sound"), ("needs-medium", "sound"), ("not needs-medium", "light"),
            ("approximate-speed-m-per-s", "sound-in-air-at-20-celsius", "343")]
science += [("rainbow-order", c, str(i + 1)) for i, c in enumerate(("red", "orange", "yellow", "green", "blue", "indigo", "violet"))]
science += [("member", c, "primary-colour-of-light") for c in ("red", "green", "blue")] + [("mixed-light-makes", "red-green-blue", "white")]
science += [("attract", "opposite-magnetic-poles"), ("repel", "like-magnetic-poles")]
science += [("member", m, "magnetic-material") for m in ("iron", "nickel", "cobalt")] + [("not member", m, "magnetic-material") for m in ("copper", "aluminium")]
science += [("member", m, "electrical-conductor") for m in ("copper", "silver", "aluminium", "gold")]
science += [("member", m, "electrical-insulator") for m in ("rubber", "glass", "plastic", "dry-wood")]
science += [("member", p, "cell-part") for p in ("nucleus", "cell-membrane", "cytoplasm", "mitochondrion", "cell-wall", "chloroplast")]
science += [("has", "plant-cell", "cell-wall"), ("has", "plant-cell", "chloroplast"), ("not has", "animal-cell", "cell-wall"),
            ("not has", "animal-cell", "chloroplast"), ("has", "animal-cell", "nucleus"), ("has", "plant-cell", "nucleus")]
science += [("function-of", p, f) for p, f in [("mitochondrion", "releases-energy-by-respiration"), ("chloroplast", "photosynthesis"),
            ("nucleus", "holds-genetic-material"), ("cell-membrane", "controls-what-enters-and-leaves-the-cell"),
            ("heart", "pumps-blood"), ("lungs", "exchange-oxygen-and-carbon-dioxide"), ("stomach", "breaks-down-food"),
            ("brain", "controls-the-body"), ("kidney", "filters-waste-from-blood"), ("small-intestine", "absorbs-nutrients"),
            ("skeleton", "supports-and-protects-the-body"), ("red-blood-cell", "carries-oxygen"), ("white-blood-cell", "fights-infection"),
            ("platelet", "helps-blood-clot"), ("root", "takes-in-water-and-minerals"), ("stem", "holds-up-the-plant-and-carries-water"),
            ("leaf", "makes-food-by-photosynthesis"), ("flower", "makes-seeds")]]
science += [("carries", "dna", "genetic-information")]
science += [("input-of", "photosynthesis", x) for x in ("carbon-dioxide", "water", "light")] + [("output-of", "photosynthesis", x) for x in ("glucose", "oxygen")]
science += [("input-of", "aerobic-respiration", x) for x in ("glucose", "oxygen")] + [("output-of", "aerobic-respiration", x) for x in ("carbon-dioxide", "water", "energy")]
science += [("member", o, "organ") for o in ("heart", "lungs", "brain", "stomach", "kidney", "liver", "skin")]
science += [("count", "bones-in-adult-human", "206"), ("count", "chambers-of-human-heart", "4"), ("count", "human-lungs", "2"),
            ("count", "adult-human-teeth", "32"), ("count", "baby-teeth", "20")]
science += [("sense-organ", o, s) for o, s in [("eye", "sight"), ("ear", "hearing"), ("nose", "smell"), ("tongue", "taste"), ("skin", "touch")]]
science += [("subclass", c, "vertebrate") for c in ("mammal", "bird", "fish", "reptile", "amphibian")]
science += [("subclass", "vertebrate", "animal"), ("subclass", "invertebrate", "animal"), ("subclass", "amphibian", "animal"),
            ("subclass", "insect", "invertebrate"), ("subclass", "arachnid", "invertebrate"), ("legs", "arachnid", "8"),
            ("body-parts", "insect", "3"), ("member", "spider", "arachnid"), ("not member", "spider", "insect"),
            ("warm-blooded", "mammal"), ("warm-blooded", "bird"), ("cold-blooded", "reptile"), ("cold-blooded", "amphibian")]
science += [("member", a, "mammal") for a in ("cat", "horse", "cow", "human", "elephant", "dolphin", "lion", "rabbit")]
science += [("member", a, "bird") for a in ("sparrow", "owl", "ostrich")] + [("member", a, "fish") for a in ("salmon", "tuna")]
science += [("member", a, "reptile") for a in ("turtle", "crocodile", "lizard")] + [("member", a, "amphibian") for a in ("frog", "salamander")]
science += [("member", a, "insect") for a in ("ant", "butterfly", "beetle")]
science += [("not member", "dolphin", "fish"), ("flies", "sparrow"), ("not flies", "ostrich"), ("lays-eggs", "bird")]
science += [("member", "lion", "carnivore"), ("member", "shark", "carnivore"), ("member", "cow", "herbivore"), ("member", "rabbit", "herbivore"),
            ("member", "human", "omnivore"), ("member", "plant", "producer"), ("member", "mushroom", "fungus"),
            ("not subclass", "fungus", "plant"), ("member", "fungus", "decomposer"), ("member", "bacteria", "decomposer")]
science += [("member", l, "earth-layer") for l in ("crust", "mantle", "outer-core", "inner-core")]
science += [("outermost-layer", "earth", "crust"), ("innermost-layer", "earth", "inner-core")]
science += [("member", r, "rock-type") for r in ("igneous", "sedimentary", "metamorphic")]
science += [("formed-from", "igneous", "cooled-magma-or-lava"), ("formed-from", "sedimentary", "layers-of-pressed-sediment"),
            ("formed-from", "metamorphic", "rock-changed-by-heat-and-pressure")]
science += [("example-of", r, t) for r, t in [("granite", "igneous"), ("basalt", "igneous"), ("sandstone", "sedimentary"),
            ("limestone", "sedimentary"), ("marble", "metamorphic"), ("slate", "metamorphic")]]
science += [("member", s, "water-cycle-stage") for s in ("evaporation", "condensation", "precipitation", "collection")]
science += [("measures", i, q) for i, q in [("thermometer", "temperature"), ("barometer", "air-pressure"), ("rain-gauge", "rainfall"),
            ("anemometer", "wind-speed"), ("ruler", "length"), ("stopwatch", "time"), ("balance", "mass"), ("ammeter", "electric-current"),
            ("voltmeter", "voltage")]]
science += [("member", l, "atmosphere-layer") for l in ("troposphere", "stratosphere", "mesosphere", "thermosphere", "exosphere")]
science += [("lowest-layer", "atmosphere", "troposphere"), ("contains", "stratosphere", "ozone-layer")]
science += [("charge", "proton", "positive"), ("charge", "neutron", "neutral"), ("charge", "electron", "negative"),
            ("found-in", "proton", "nucleus-of-atom"), ("found-in", "neutron", "nucleus-of-atom"), ("found-around", "electron", "nucleus-of-atom"),
            ("atomic-number-counts", "protons")]
science_laws += [{"id": "law-insects-have-six-legs", "meaning": law("animal", "insect", "has-six-legs")},
                 {"id": "law-fish-live-in-water", "meaning": law("animal", "fish", "lives-in-water")}]

# Geography: more countries with capitals that are not in dispute, borders, rivers, seas, mountains, deserts, lines
# on the globe and the compass. Countries whose capital or continent is argued over are left out on purpose.
more_capitals = [
    ("portugal", "lisbon", "europe"), ("ireland", "dublin", "europe"), ("belgium", "brussels", "europe"), ("austria", "vienna", "europe"),
    ("poland", "warsaw", "europe"), ("czechia", "prague", "europe"), ("hungary", "budapest", "europe"), ("greece", "athens", "europe"),
    ("sweden", "stockholm", "europe"), ("norway", "oslo", "europe"), ("denmark", "copenhagen", "europe"), ("finland", "helsinki", "europe"),
    ("iceland", "reykjavik", "europe"), ("romania", "bucharest", "europe"), ("bulgaria", "sofia", "europe"), ("ukraine", "kyiv", "europe"),
    ("croatia", "zagreb", "europe"), ("serbia", "belgrade", "europe"), ("slovakia", "bratislava", "europe"), ("slovenia", "ljubljana", "europe"),
    ("estonia", "tallinn", "europe"), ("latvia", "riga", "europe"), ("lithuania", "vilnius", "europe"), ("malta", "valletta", "europe"),
    ("albania", "tirana", "europe"),
    ("south-korea", "seoul", "asia"), ("thailand", "bangkok", "asia"), ("vietnam", "hanoi", "asia"), ("philippines", "manila", "asia"),
    ("nepal", "kathmandu", "asia"), ("bhutan", "thimphu", "asia"), ("iran", "tehran", "asia"), ("iraq", "baghdad", "asia"),
    ("saudi-arabia", "riyadh", "asia"), ("united-arab-emirates", "abu-dhabi", "asia"), ("qatar", "doha", "asia"), ("jordan", "amman", "asia"),
    ("lebanon", "beirut", "asia"), ("singapore", "singapore", "asia"), ("mongolia", "ulaanbaatar", "asia"), ("cambodia", "phnom-penh", "asia"),
    ("laos", "vientiane", "asia"), ("uzbekistan", "tashkent", "asia"), ("oman", "muscat", "asia"), ("kuwait", "kuwait-city", "asia"),
    ("maldives", "male", "asia"),
    ("morocco", "rabat", "africa"), ("algeria", "algiers", "africa"), ("tunisia", "tunis", "africa"), ("ethiopia", "addis-ababa", "africa"),
    ("uganda", "kampala", "africa"), ("rwanda", "kigali", "africa"), ("senegal", "dakar", "africa"), ("zimbabwe", "harare", "africa"),
    ("zambia", "lusaka", "africa"), ("angola", "luanda", "africa"), ("mozambique", "maputo", "africa"), ("botswana", "gaborone", "africa"),
    ("namibia", "windhoek", "africa"), ("madagascar", "antananarivo", "africa"), ("cameroon", "yaounde", "africa"), ("mali", "bamako", "africa"),
    ("niger", "niamey", "africa"), ("malawi", "lilongwe", "africa"), ("sierra-leone", "freetown", "africa"), ("liberia", "monrovia", "africa"),
    ("democratic-republic-of-the-congo", "kinshasa", "africa"),
    ("cuba", "havana", "north-america"), ("jamaica", "kingston", "north-america"), ("guatemala", "guatemala-city", "north-america"),
    ("costa-rica", "san-jose", "north-america"), ("panama", "panama-city", "north-america"), ("honduras", "tegucigalpa", "north-america"),
    ("haiti", "port-au-prince", "north-america"), ("dominican-republic", "santo-domingo", "north-america"),
    ("el-salvador", "san-salvador", "north-america"), ("nicaragua", "managua", "north-america"),
    ("chile", "santiago", "south-america"), ("peru", "lima", "south-america"), ("colombia", "bogota", "south-america"),
    ("venezuela", "caracas", "south-america"), ("ecuador", "quito", "south-america"), ("uruguay", "montevideo", "south-america"),
    ("paraguay", "asuncion", "south-america"), ("guyana", "georgetown", "south-america"), ("suriname", "paramaribo", "south-america"),
    ("fiji", "suva", "oceania"), ("papua-new-guinea", "port-moresby", "oceania"), ("samoa", "apia", "oceania"), ("tonga", "nukualofa", "oceania")]
for country, capital, cont in more_capitals:
    geo += [("member", country, "country"), ("capital-of", capital, country), ("located-in", country, cont)]
geo += [("borders", a, b) for a, b in [("canada", "united-states"), ("united-states", "mexico"), ("france", "spain"), ("france", "germany"),
        ("france", "italy"), ("spain", "portugal"), ("germany", "poland"), ("germany", "austria"), ("india", "nepal"), ("india", "bangladesh"),
        ("india", "bhutan"), ("china", "mongolia"), ("china", "nepal"), ("brazil", "argentina"), ("argentina", "chile"), ("kenya", "uganda")]]
rivers = [("nile", ("egypt",), "mediterranean-sea"), ("amazon", ("brazil", "peru"), "atlantic"), ("ganges", ("india", "bangladesh"), "bay-of-bengal"),
          ("thames", ("united-kingdom",), "north-sea"), ("seine", ("france",), "english-channel"), ("danube", ("germany", "austria", "hungary"), "black-sea"),
          ("rhine", ("switzerland", "germany"), "north-sea"), ("yangtze", ("china",), "east-china-sea")]
for river, countries, sea in rivers:
    geo += [("member", river, "river"), ("flows-into", river, sea)] + [("flows-through", river, c) for c in countries]
geo += [("member", m, "mountain-range") for m in ("himalayas", "andes", "alps", "rocky-mountains")]
geo += [("located-in", "himalayas", "asia"), ("located-in", "andes", "south-america"), ("located-in", "alps", "europe"),
        ("located-in", "rocky-mountains", "north-america"), ("highest-mountain-above-sea-level", "mount-everest"),
        ("located-in", "mount-everest", "himalayas"), ("on-border-of", "mount-everest", "nepal", "china"),
        ("longest-mountain-range-on-land", "andes"), ("highest-waterfall", "angel-falls"), ("located-in", "angel-falls", "venezuela"),
        ("deepest-ocean-trench", "mariana-trench"), ("located-in", "mariana-trench", "pacific")]
geo += [("member", d, "desert") for d in ("sahara", "gobi", "atacama")]
geo += [("located-in", "sahara", "africa"), ("located-in", "gobi", "asia"), ("located-in", "atacama", "south-america"),
        ("largest-hot-desert", "sahara"), ("largest-continent", "asia"), ("smallest-continent", "oceania"), ("largest-country-by-area", "russia"),
        ("smallest-country-by-area", "vatican-city"), ("smallest-ocean", "arctic"), ("second-largest-ocean", "atlantic"),
        ("largest-island", "greenland"), ("approximate-percent-of-surface-covered-by-water", "earth", "71"), ("member", "antarctica", "polar-region")]
geo += [("latitude-degrees", "equator", "0"), ("latitude-degrees", "north-pole", "90-north"), ("latitude-degrees", "south-pole", "90-south"),
        ("longitude-degrees", "prime-meridian", "0"), ("passes-through", "prime-meridian", "greenwich"),
        ("divides", "equator", "northern-and-southern-hemisphere"), ("divides", "prime-meridian", "eastern-and-western-hemisphere")]
geo += [("member", l, "line-of-latitude") for l in ("equator", "tropic-of-cancer", "tropic-of-capricorn", "arctic-circle", "antarctic-circle")]
geo += [("member", d, "direction") for d in ("northeast", "northwest", "southeast", "southwest")]
geo += [("opposite", "northeast", "southwest"), ("opposite", "northwest", "southeast")]
geo += [("compass-bearing-degrees", d, n) for d, n in [("north", "0"), ("east", "90"), ("south", "180"), ("west", "270")]]
geo += [("usually-at-top-of-map", "north")]

# Computing: units, number bases, character codes, gates, hardware, networks, data structures, algorithms, formats
# and the words behind common short forms. No product or company names are added.
computing += [("unit-size", big, small, n) for big, small, n in [
    ("terabyte", "gigabyte", "1000"), ("petabyte", "terabyte", "1000"), ("mebibyte", "kibibyte", "1024"), ("gibibyte", "mebibyte", "1024"),
    ("tebibyte", "gibibyte", "1024"), ("nibble", "bit", "4"), ("byte", "nibble", "2"), ("kilobit", "bit", "1000"), ("megabit", "kilobit", "1000"),
    ("gigabit", "megabit", "1000")]]
computing += [("number-base", b, n) for b, n in [("binary", "2"), ("octal", "8"), ("decimal", "10"), ("hexadecimal", "16")]]
computing += [("hexadecimal-digit", d) for d in "0123456789abcdef"]
computing += [("binary-of", str(n), format(n, "b")) for n in range(0, 17)]
computing += [("hexadecimal-of", str(n), format(n, "x")) for n in (10, 11, 12, 13, 14, 15, 16, 255)]
computing += [("power-of-two", str(e), str(2 ** e)) for e in range(0, 17)]
computing += [("values-in-one-byte", "256"), ("largest-unsigned-byte", "255")]
computing += [("ascii-code", c, n) for c, n in [("A", "65"), ("Z", "90"), ("a", "97"), ("z", "122"), ("0", "48"), ("space", "32")]]
computing += [("ascii-bits", "7"), ("member", "ascii", "character-encoding"), ("member", "utf-8", "character-encoding"),
              ("can-encode-all-of-unicode", "utf-8")]
computing += [("member", g, "logic-gate") for g in ("and", "or", "not", "nand", "nor", "xor")]
computing += [("universal-gate", "nand"), ("universal-gate", "nor")]
computing += [("member", h, "hardware") for h in ("gpu", "motherboard", "power-supply", "ram", "rom", "ssd", "hard-disk-drive")]
computing += [("loses-contents-when-off", "ram"), ("not loses-contents-when-off", "rom"), ("not loses-contents-when-off", "ssd"),
              ("not loses-contents-when-off", "hard-disk-drive"), ("has-moving-parts", "hard-disk-drive"), ("not has-moving-parts", "ssd"),
              ("usually-faster-than", "ssd", "hard-disk-drive"), ("usually-faster-than", "ram", "ssd"), ("usually-faster-than", "cpu-cache", "ram")]
computing += [("member", d, "input-device") for d in ("microphone", "scanner", "webcam", "touchscreen")]
computing += [("member", d, "output-device") for d in ("speaker", "projector", "headphones", "touchscreen")]
computing += [("stands-for", a, b) for a, b in [
    ("cpu", "central-processing-unit"), ("gpu", "graphics-processing-unit"), ("ram", "random-access-memory"), ("rom", "read-only-memory"),
    ("ssd", "solid-state-drive"), ("hdd", "hard-disk-drive"), ("usb", "universal-serial-bus"), ("os", "operating-system"),
    ("url", "uniform-resource-locator"), ("html", "hypertext-markup-language"), ("http", "hypertext-transfer-protocol"),
    ("https", "hypertext-transfer-protocol-secure"), ("ip", "internet-protocol"), ("tcp", "transmission-control-protocol"),
    ("udp", "user-datagram-protocol"), ("dns", "domain-name-system"), ("lan", "local-area-network"), ("wan", "wide-area-network"),
    ("pdf", "portable-document-format"), ("csv", "comma-separated-values"), ("json", "javascript-object-notation"),
    ("xml", "extensible-markup-language"), ("sql", "structured-query-language"), ("ai", "artificial-intelligence"),
    ("api", "application-programming-interface"), ("gui", "graphical-user-interface"), ("cli", "command-line-interface"),
    ("isp", "internet-service-provider"), ("vpn", "virtual-private-network"), ("ftp", "file-transfer-protocol"),
    ("smtp", "simple-mail-transfer-protocol"), ("dhcp", "dynamic-host-configuration-protocol"), ("nic", "network-interface-card"),
    ("ascii", "american-standard-code-for-information-interchange")]]
computing += [("default-port", p, n) for p, n in [("ftp", "21"), ("ssh", "22"), ("telnet", "23"), ("smtp", "25"), ("dns", "53"),
                                                   ("http", "80"), ("https", "443")]]
computing += [("address-bits", "ipv4", "32"), ("address-bits", "ipv6", "128"), ("address-bits", "mac-address", "48"),
              ("loopback-address", "ipv4", "127.0.0.1"), ("loopback-address", "ipv6", "::1")]
computing += [("member", r, "private-ipv4-range") for r in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
computing += [("member", d, "network-device") for d in ("router", "switch", "modem", "access-point")]
computing += [("osi-layer-number", l, str(i + 1)) for i, l in enumerate(("physical", "data-link", "network", "transport", "session", "presentation", "application"))]
computing += [("osi-layer-of", p, l) for p, l in [("ethernet", "data-link"), ("ip", "network"), ("tcp", "transport"), ("udp", "transport"),
                                                   ("http", "application"), ("dns", "application")]]
computing += [("connection-oriented", "tcp"), ("not connection-oriented", "udp")]
computing += [("member", t, "data-type") for t in ("integer", "float", "string", "boolean", "character")]
computing += [("values-of", "boolean", "true-or-false")]
computing += [("member", c, "programming-concept") for c in ("variable", "loop", "function", "condition", "array", "recursion")]
computing += [("member", d, "data-structure") for d in ("array", "linked-list", "stack", "queue", "tree", "graph", "hash-table")]
computing += [("order", "stack", "last-in-first-out"), ("order", "queue", "first-in-first-out")]
computing += [("member", a, "sorting-algorithm") for a in ("bubble-sort", "insertion-sort", "selection-sort", "merge-sort", "quicksort")]
computing += [("worst-case-time", a, t) for a, t in [("bubble-sort", "n-squared"), ("insertion-sort", "n-squared"), ("merge-sort", "n-log-n"),
                                                      ("quicksort", "n-squared"), ("linear-search", "n"), ("binary-search", "log-n")]]
computing += [("average-case-time", "quicksort", "n-log-n"), ("needs-sorted-input", "binary-search")]
computing += [("member", t, "translator") for t in ("compiler", "interpreter", "assembler")]
computing += [("translates", "compiler", "source-code-to-machine-code"), ("translates", "assembler", "assembly-language-to-machine-code")]
computing += [("member", f, "image-format") for f in ("png", "jpeg", "gif", "svg")]
computing += [("lossless", "png"), ("lossy", "jpeg"), ("member", "svg", "vector-image-format"), ("member", "mp3", "audio-format"),
              ("member", "wav", "audio-format"), ("member", "mp4", "video-format"), ("member", "zip", "archive-format"),
              ("member", "txt", "file-format"), ("member", "xml", "file-format"), ("holds", "txt", "plain-text")]
computing += [("member", m, "malware") for m in ("virus", "worm", "trojan", "ransomware", "spyware")]
computing += [("encrypts", "https", "web-traffic"), ("member", "aes", "symmetric-cipher"),
              ("uses-one-shared-key", "symmetric-encryption"), ("uses-public-and-private-key", "asymmetric-encryption"),
              ("member", "sha-256", "hash-function"), ("output-bits", "sha-256", "256"), ("one-way", "hash-function")]

# Logic: truth tables, equivalences, argument forms, fallacies, quantifiers, laws of thought and sets.
TF = ("true", "false")
ops = {"and": lambda a, b: a and b, "or": lambda a, b: a or b, "xor": lambda a, b: a != b, "if-then": lambda a, b: (not a) or b,
       "if-and-only-if": lambda a, b: a == b, "nand": lambda a, b: not (a and b), "nor": lambda a, b: not (a or b)}
for op, fn in ops.items():
    logic += [("truth-table", op, x, y, TF[0] if fn(x == "true", y == "true") else TF[1]) for x in TF for y in TF]
logic += [("truth-table-not", "true", "false"), ("truth-table-not", "false", "true")]
logic += [("member", c, "connective") for c in ("xor", "if-and-only-if", "nand", "nor")]
logic += [("symbol-of", c, s) for c, s in [("and", "∧"), ("or", "∨"), ("not", "¬"), ("if-then", "→"), ("if-and-only-if", "↔"),
                                            ("for-all", "∀"), ("there-exists", "∃"), ("union", "∪"), ("intersection", "∩"), ("element-of", "∈")]]
logic += [("member", "true", "truth-value"), ("member", "false", "truth-value"), ("opposite", "true", "false")]
logic += [("truth-table-rows", str(n), str(2 ** n)) for n in range(1, 6)]
logic += [("equivalent", a, b) for a, b in [("not-not-p", "p"), ("not-both-p-and-q", "not-p-or-not-q"), ("not-either-p-or-q", "not-p-and-not-q"),
          ("if-p-then-q", "if-not-q-then-not-p"), ("if-p-then-q", "not-p-or-q"), ("p-if-and-only-if-q", "if-p-then-q-and-if-q-then-p"),
          ("p-and-q", "q-and-p"), ("p-or-q", "q-or-p")]]
logic += [("not equivalent", "if-p-then-q", "if-q-then-p"), ("not equivalent", "if-p-then-q", "if-not-p-then-not-q")]
logic += [("name-of", "if-q-then-p", "converse"), ("name-of", "if-not-p-then-not-q", "inverse"), ("name-of", "if-not-q-then-not-p", "contrapositive"),
          ("states", "de-morgans-law", "not-both-p-and-q-equals-not-p-or-not-q")]
logic += [("commutative", "and"), ("commutative", "or"), ("not commutative", "if-then"), ("associative", "and"), ("associative", "or"),
          ("idempotent", "and"), ("idempotent", "or")]
logic += [("part-of", "antecedent", "conditional"), ("part-of", "consequent", "conditional"), ("part-of", "premise", "argument"),
          ("part-of", "conclusion", "argument"), ("sufficient-condition-in", "p", "if-p-then-q"), ("necessary-condition-in", "q", "if-p-then-q")]
logic += [("member", f, "valid-form") for f in ("constructive-dilemma", "destructive-dilemma", "simplification", "conjunction-introduction",
                                                 "disjunction-introduction")]
logic += [("not member", "affirming-the-consequent", "valid-form"), ("not member", "denying-the-antecedent", "valid-form")]
logic += [("form-pattern", f, p) for f, p in [("modus-ponens", "if-p-then-q;p;so-q"), ("modus-tollens", "if-p-then-q;not-q;so-not-p"),
          ("hypothetical-syllogism", "if-p-then-q;if-q-then-r;so-if-p-then-r"), ("disjunctive-syllogism", "p-or-q;not-p;so-q"),
          ("affirming-the-consequent", "if-p-then-q;q;so-p"), ("denying-the-antecedent", "if-p-then-q;not-p;so-not-q"),
          ("simplification", "p-and-q;so-p"), ("conjunction-introduction", "p;q;so-p-and-q"),
          ("categorical-syllogism-barbara", "all-m-are-p;all-s-are-m;so-all-s-are-p")]]
logic += [("subclass", "formal-fallacy", "fallacy"), ("subclass", "informal-fallacy", "fallacy"),
          ("member", "affirming-the-consequent", "formal-fallacy"), ("member", "denying-the-antecedent", "formal-fallacy")]
fallacies = [("ad-hominem", "attacks-the-person-instead-of-the-argument"), ("straw-man", "argues-against-a-weaker-version-of-the-claim"),
             ("false-dilemma", "offers-two-choices-when-there-are-more"), ("slippery-slope", "claims-a-small-step-must-lead-to-an-extreme"),
             ("hasty-generalization", "draws-a-rule-from-too-few-cases"), ("red-herring", "changes-the-subject-to-distract"),
             ("appeal-to-irrelevant-authority", "cites-someone-who-is-not-an-expert-on-the-matter"),
             ("post-hoc", "assumes-what-came-before-must-be-the-cause"), ("tu-quoque", "answers-criticism-by-pointing-at-the-critic"),
             ("appeal-to-ignorance", "treats-lack-of-proof-as-proof-of-the-opposite"), ("equivocation", "uses-one-word-in-two-senses"),
             ("fallacy-of-composition", "assumes-the-whole-has-the-traits-of-its-parts"),
             ("fallacy-of-division", "assumes-the-parts-have-the-traits-of-the-whole"), ("loaded-question", "asks-a-question-with-a-hidden-assumption"),
             ("gamblers-fallacy", "thinks-past-random-events-change-future-odds"), ("sunk-cost-fallacy", "keeps-going-because-of-what-was-already-spent"),
             ("appeal-to-emotion", "uses-feelings-in-place-of-reasons"), ("appeal-to-tradition", "says-it-is-right-because-it-was-always-done"),
             ("no-true-scotsman", "redefines-a-group-to-dismiss-a-counterexample"), ("circular-reasoning", "assumes-the-conclusion-in-a-premise"),
             ("appeal-to-popularity", "says-it-is-true-because-many-believe-it")]
for f, what in fallacies:
    logic += [("member", f, "informal-fallacy"), ("what-it-does", f, what)]
logic += [("member", f, "fallacy") for f, _ in fallacies if f not in ("circular-reasoning", "appeal-to-popularity")]
logic += [("member", r, "reasoning-type") for r in ("deduction", "induction", "abduction")]
logic += [("guarantees-true-conclusion-from-true-premises", "valid-deduction"), ("not guarantees-true-conclusion-from-true-premises", "induction"),
          ("means", "sound-argument", "valid-with-all-premises-true"), ("means", "valid-argument", "conclusion-follows-if-premises-are-true")]
logic += [("member", q, "quantifier") for q in ("all", "some", "none")]
logic += [("negation-of", "all-s-are-p", "some-s-are-not-p"), ("negation-of", "some-s-are-p", "no-s-are-p"),
          ("contrary", "all-s-are-p", "no-s-are-p"), ("subcontrary", "some-s-are-p", "some-s-are-not-p")]
logic += [("member", l, "law-of-thought") for l in ("law-of-identity", "law-of-non-contradiction", "law-of-excluded-middle")]
logic += [("states", "law-of-identity", "p-is-p"), ("states", "law-of-non-contradiction", "not-both-p-and-not-p"),
          ("states", "law-of-excluded-middle", "p-or-not-p")]
logic += [("member", "p-or-not-p", "tautology"), ("member", "p-and-not-p", "contradiction"), ("always-true", "tautology"),
          ("always-false", "contradiction"), ("sometimes-true-sometimes-false", "contingency")]
logic += [("member", s, "set-operation") for s in ("union", "intersection", "complement", "difference")]
logic += [("set-operation-matches", "union", "or"), ("set-operation-matches", "intersection", "and"), ("set-operation-matches", "complement", "not"),
          ("subset-of-every-set", "empty-set")]

# Common sense: colours, opposites, tools, places, parts, materials, animals, the body, weather, manners, family
# words and how everyday things behave.
common += [("member", c, "colour") for c in ("red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "black", "white", "grey")]
common += [("usual-colour", t, c) for t, c in [("clear-daytime-sky", "blue"), ("grass", "green"), ("snow", "white"), ("coal", "black"),
           ("ripe-banana", "yellow"), ("blood", "red")]]
common += [("member", c, "primary-colour-of-paint") for c in ("red", "yellow", "blue")]
common += [("mixed-paint-makes", a, b) for a, b in [("blue-and-yellow", "green"), ("red-and-yellow", "orange"), ("red-and-blue", "purple"),
           ("black-and-white", "grey")]]
common += [("opposite", a, b) for a, b in [("hot", "cold"), ("big", "small"), ("up", "down"), ("open", "closed"), ("full", "empty"),
           ("fast", "slow"), ("light", "dark"), ("wet", "dry"), ("young", "old"), ("happy", "sad"), ("high", "low"), ("early", "late"),
           ("left", "right"), ("in", "out"), ("push", "pull"), ("day", "night"), ("asleep", "awake"), ("heavy", "light-in-weight"),
           ("before", "after"), ("first", "last"), ("buy", "sell"), ("win", "lose")]]
common += [("used-for", t, u) for t, u in [("scissors", "cutting"), ("hammer", "driving-nails"), ("pen", "writing"),
           ("toothbrush", "cleaning-teeth"), ("soap", "washing"), ("broom", "sweeping"), ("spoon", "eating-soup"), ("cup", "drinking"),
           ("bed", "sleeping"), ("chair", "sitting"), ("oven", "baking"), ("refrigerator", "keeping-food-cold"), ("ladder", "reaching-high-places"),
           ("map", "finding-the-way"), ("towel", "drying"), ("needle", "sewing"), ("shovel", "digging"), ("kettle", "boiling-water"),
           ("telephone", "talking-at-a-distance"), ("camera", "taking-pictures"), ("calendar", "keeping-track-of-dates"), ("wallet", "carrying-money")]]
common += [("place-for", p, u) for p, u in [("school", "learning"), ("library", "borrowing-books"), ("post-office", "sending-mail"),
           ("airport", "taking-flights"), ("train-station", "taking-trains"), ("restaurant", "eating-meals"), ("kitchen", "cooking"),
           ("bedroom", "sleeping"), ("supermarket", "buying-food"), ("park", "playing-outdoors"), ("farm", "growing-food"),
           ("museum", "seeing-exhibits"), ("hospital", "caring-for-sick-people"), ("fire-station", "keeping-fire-engines")]]
common += [("part-of", a, b) for a, b in [("wheel", "car"), ("wing", "bird"), ("page", "book"), ("leaf", "tree"), ("finger", "hand"),
           ("roof", "house"), ("keyboard-key", "keyboard"), ("door", "room"), ("screen", "phone"), ("handle", "cup")]]
common += [("made-from", a, b) for a, b in [("paper", "wood"), ("bread", "flour"), ("cheese", "milk"), ("butter", "milk"), ("glass", "sand"),
           ("ice", "water"), ("flour", "grain")]]
common += [("comes-from", a, b) for a, b in [("wool", "sheep"), ("milk", "cow"), ("egg", "chicken"), ("honey", "bee"), ("silk", "silkworm")]]
common += [("sound-of", a, s) for a, s in [("dog", "bark"), ("cat", "meow"), ("cow", "moo"), ("sheep", "baa"), ("duck", "quack"),
           ("lion", "roar"), ("horse", "neigh"), ("owl", "hoot"), ("pig", "oink"), ("snake", "hiss"), ("bee", "buzz")]]
common += [("young-of", a, y) for a, y in [("dog", "puppy"), ("cat", "kitten"), ("cow", "calf"), ("sheep", "lamb"), ("horse", "foal"),
           ("duck", "duckling"), ("frog", "tadpole"), ("goat", "kid"), ("bear", "cub"), ("lion", "cub"), ("chicken", "chick"), ("kangaroo", "joey")]]
common += [("home-of", a, h) for a, h in [("bird", "nest"), ("bee", "hive"), ("spider", "web"), ("rabbit", "burrow")]]
common += [("lives-in", a, h) for a, h in [("fish", "water"), ("camel", "desert"), ("polar-bear", "arctic")]]
common += [("grows-into", a, b) for a, b in [("seed", "plant"), ("caterpillar", "butterfly"), ("tadpole", "frog"), ("child", "adult"),
           ("acorn", "oak-tree"), ("chick", "chicken")]]
common += [("used-for", p, u) for p, u in [("eyes", "seeing"), ("ears", "hearing"), ("nose", "smelling"), ("tongue", "tasting"),
           ("legs", "walking"), ("teeth", "chewing")]]
common += [("count", t, n) for t, n in [("fingers-on-one-hand", "5"), ("wheels-on-a-bicycle", "2"), ("wheels-on-a-tricycle", "3"),
           ("wheels-on-a-car", "4"), ("legs-on-a-dog", "4"), ("legs-on-a-spider", "8"), ("sides-of-a-coin", "2"), ("eggs-in-a-dozen", "12"),
           ("cards-in-a-standard-deck", "52")]]
common += [("floats-on-water", "cork"), ("not floats-on-water", "iron-nail"), ("needs", "fire", "oxygen"), ("transparent", "clear-glass"),
           ("not transparent", "wood"), ("rolls", "ball"), ("breaks-easily", "glass"), ("melts-when-heated", "butter"),
           ("melts-when-heated", "chocolate"), ("boils-when-heated-enough", "water"), ("freezes-when-cold-enough", "water"),
           ("dries-in-the-sun", "wet-clothes"), ("casts-a-shadow-in-light", "opaque-object"), ("wet", "rain")]
common += [("bigger-than", a, b) for a, b in [("sun", "earth"), ("earth", "moon"), ("elephant", "mouse"), ("ocean", "lake"),
           ("mountain", "hill"), ("city", "village")]]
common += [("taller-than", "giraffe", "horse"), ("heavier-than", "elephant", "horse")]
common += [("comes-before", "breakfast", "lunch"), ("comes-before", "lunch", "dinner")]
common += [("alive", a) for a in ("dog", "flower", "bird")] + [("not alive", a) for a in ("chair", "car", "water", "cloud")]
common += [("member", t, "hot-thing") for t in ("sun", "oven", "stove", "boiling-water")]
common += [("member", t, "cold-thing") for t in ("snow", "freezer")] + [("member", t, "sharp-thing") for t in ("needle", "broken-glass")]
common += [("member", w, "precipitation") for w in ("rain", "snow", "hail", "sleet")]
common += [("comes-with", "thunder", "lightning"), ("seen-before-heard", "lightning", "thunder"), ("appears-with-sun-after-rain", "rainbow")]
common += [("said-when", w, s) for w, s in [("hello", "meeting-someone"), ("goodbye", "leaving"), ("thank-you", "receiving-help-or-a-gift"),
           ("sorry", "making-a-mistake"), ("please", "asking-for-something"), ("excuse-me", "getting-past-or-getting-attention")]]
common += [("means", "red-traffic-light", "stop"), ("means", "green-traffic-light", "go")]
common += [("means", w, m) for w, m in [("grandparent", "parent-of-a-parent"), ("sibling", "child-of-the-same-parents"),
           ("aunt", "sister-of-a-parent"), ("uncle", "brother-of-a-parent"), ("cousin", "child-of-an-aunt-or-uncle"),
           ("niece", "daughter-of-a-sibling"), ("nephew", "son-of-a-sibling"), ("grandchild", "child-of-a-child")]]

# English: labelled sentences for the language learner. Each sentence comes with its meaning over concept ids that
# stay the same everywhere (p- people, v- actions, t- things, c- cities, a- qualities, n- kinds of person; "self"
# and "listener" are the grammar pack's words for I and you). Every word appears in several sentences, so the
# learner can tell which word goes with which concept. Two combinations are never taught (Sara eating fish, Omar
# drinking juice), so a test can check that a new sentence from taught words is still read.
english = []
def meaning(predicate, roles, **more):
    return {"predicate": predicate, "roles": dict(roles), "polarity": "positive", "modality": "asserted", "act": "state", **more}
def lesson(text, m):
    english.append({"id": f"en-{len(english) + 1:03d}", "kind": "utterance", "origin": "document", "lang": "en", "text": text, "meaning": m})

people = [("Tom", "p-tom"), ("Sara", "p-sara"), ("Mina", "p-mina"), ("Rahim", "p-rahim"), ("Lena", "p-lena"), ("Omar", "p-omar")]
VERB = {"eat": ("eats", "ate", "v-eat"), "drink": ("drinks", "drank", "v-drink"), "buy": ("buys", "bought", "v-buy"),
        "cook": ("cooks", "cooked", "v-cook"), "like": ("likes", "liked", "v-like"), "want": ("wants", "wanted", "v-want"),
        "give": ("gives", "gave", "v-give"), "send": ("sends", "sent", "v-send"), "live": ("lives", "lived", "v-live"),
        "work": ("works", "worked", "v-work"), "come": ("comes", "came", "v-come"), "write": ("writes", "wrote", "v-write"),
        "talk": ("talks", "talked", "v-talk"), "read": ("reads", "read", "v-read")}
THING = {"rice": "t-rice", "bread": "t-bread", "fish": "t-fish", "soup": "t-soup", "meat": "t-meat", "milk": "t-milk", "tea": "t-tea",
         "water": "t-water", "juice": "t-juice", "a book": "t-book", "a letter": "t-letter", "a gift": "t-gift", "a pen": "t-pen",
         "a pencil": "t-pencil", "a spoon": "t-spoon", "a fork": "t-fork", "music": "t-music", "science": "t-science",
         "history": "t-history", "art": "t-art"}
CITY = {"Ottawa": "c-ottawa", "Dhaka": "c-dhaka", "London": "c-london", "Paris": "c-paris", "Tokyo": "c-tokyo"}

def say_verb(subject, verb, rest, roles, form):
    """One sentence in one of ten shapes. The words follow the English grammar pack, so they read back the same."""
    third, past, concept = VERB[verb]
    tail = (" " + rest) if rest else ""
    shapes = {
        "present": (f"{subject} {third}{tail}.", {}), "negative": (f"{subject} does not {verb}{tail}.", {"polarity": "negative"}),
        "possible": (f"{subject} may {verb}{tail}.", {"modality": "possible"}), "ask": (f"Does {subject} {verb}{tail}?", {"act": "ask"}),
        "past": (f"{subject} {past}{tail}.", {"tense": "past"}), "future": (f"{subject} will {verb}{tail}.", {"tense": "future"}),
        "past-negative": (f"{subject} did not {verb}{tail}.", {"polarity": "negative", "tense": "past"}),
        "ask-past": (f"Did {subject} {verb}{tail}?", {"act": "ask", "tense": "past"}),
        "ask-future": (f"Will {subject} {verb}{tail}?", {"act": "ask", "tense": "future"}),
        "possible-negative": (f"{subject} may not {verb}{tail}.", {"polarity": "negative", "modality": "possible"})}
    text, more = shapes[form]
    lesson(text, meaning(concept, roles, **more))

def say_be(subject, complement, predicate, form, the=False):
    """A sentence with "is": a quality (happy) or a kind of person (a teacher)."""
    s = ("the " + subject) if the else subject
    S = s[0].upper() + s[1:]
    shapes = {
        "present": (f"{S} is {complement}.", {}), "negative": (f"{S} is not {complement}.", {"polarity": "negative"}),
        "possible": (f"{S} may be {complement}.", {"modality": "possible"}), "ask": (f"Is {s} {complement}?", {"act": "ask"}),
        "past": (f"{S} was {complement}.", {"tense": "past"}), "future": (f"{S} will be {complement}.", {"tense": "future"}),
        "past-negative": (f"{S} was not {complement}.", {"polarity": "negative", "tense": "past"}),
        "ask-past": (f"Was {s} {complement}?", {"act": "ask", "tense": "past"}),
        "ask-future": (f"Will {s} be {complement}?", {"act": "ask", "tense": "future"}),
        "possible-negative": (f"{S} may not be {complement}.", {"polarity": "negative", "modality": "possible"})}
    text, more = shapes[form]
    subject_id = THING.get(subject) or dict(people)[subject]
    lesson(text, meaning(predicate, {"subject": subject_id}, **more))

CYCLE = ["present", "negative", "present", "possible", "ask", "present", "past", "future", "past-negative", "ask-past", "present",
         "ask-future", "possible-negative"]
SHORT = ["present", "past", "negative", "ask", "future", "present", "possible", "ask-past"]
turn = {"n": 0}
def next_form(cycle):
    turn["n"] += 1
    return cycle[turn["n"] % len(cycle)]

objects = {"eat": ["rice", "bread", "fish", "soup"], "drink": ["milk", "tea", "water", "juice"], "buy": ["rice", "bread", "fish", "milk", "tea", "juice"],
           "cook": ["rice", "fish", "meat"], "like": ["rice", "bread", "fish", "soup", "milk", "tea", "water", "juice"], "want": ["bread", "soup", "tea", "water"]}
never = {("p-sara", "eat", "fish"), ("p-omar", "drink", "juice")}
for name, p in people:
    for verb, things in objects.items():
        for thing in things:
            if (p, verb, thing) in never: continue
            say_verb(name, verb, thing, {"agent": p, "theme": THING[thing]}, next_form(CYCLE))

names = [n for n, _ in people]
for i, (name, p) in enumerate(people):
    for k in (1, 2):
        other, o = people[(i + k) % len(people)]
        gift = ["bread", "milk", "a book"][(i + k) % 3]
        say_verb(name, "give", f"{gift} to {other}", {"agent": p, "theme": THING[gift], "recipient": o}, next_form(SHORT))
        sent = ["a letter", "a gift"][(i + k) % 2]
        say_verb(name, "send", f"{sent} to {people[(i + k + 2) % len(people)][0]}",
                 {"agent": p, "theme": THING[sent], "recipient": people[(i + k + 2) % len(people)][1]}, next_form(SHORT))
cities = list(CITY)
for i, (name, p) in enumerate(people):
    for k in (0, 1):
        city = cities[(i + k) % len(cities)]
        say_verb(name, "live", f"in {city}", {"agent": p, "location": CITY[city]}, next_form(SHORT))
        city = cities[(i + k + 2) % len(cities)]
        say_verb(name, "work", f"in {city}", {"agent": p, "location": CITY[city]}, next_form(SHORT))
        city = cities[(i + k + 3) % len(cities)]
        say_verb(name, "come", f"from {city}", {"agent": p, "source": CITY[city]}, next_form(SHORT))
        tool = ["a pen", "a pencil"][(i + k) % 2]
        say_verb(name, "write", f"with {tool}", {"agent": p, "instrument": THING[tool]}, next_form(SHORT))
        food = ["rice", "soup", "fish", "meat"][(i + k) % 4]
        tool = "a spoon" if food == "soup" else "a fork"
        if (p, "eat", food) not in never:
            say_verb(name, "eat", f"{food} with {tool}", {"agent": p, "theme": THING[food], "instrument": THING[tool]}, next_form(SHORT))
        other, o = people[(i + k + 1) % len(people)]
        food = ["rice", "fish", "meat"][(i + k) % 3]
        say_verb(name, "cook", f"{food} for {other}", {"agent": p, "theme": THING[food], "beneficiary": o}, next_form(SHORT))
        topic = ["music", "science", "history", "art"][(i + k) % 4]
        say_verb(name, "talk", f"about {topic}", {"agent": p, "topic": THING[topic]}, next_form(SHORT))
        topic = ["music", "science", "history", "art"][(i + k + 2) % 4]
        say_verb(name, "read", f"about {topic}", {"agent": p, "topic": THING[topic]}, next_form(SHORT))

qualities = ["happy", "tired", "hungry", "busy", "kind", "tall", "sad"]
for name, p in people:
    for q in qualities:
        if (name, q) == ("Lena", "tall"): continue
        say_be(name, q, "a-" + q, next_form(CYCLE))
for thing, qs in [("tea", ["hot", "cold", "sweet"]), ("soup", ["hot", "cold"]), ("water", ["cold", "hot"]), ("milk", ["fresh", "cold"]),
                  ("bread", ["fresh"]), ("rice", ["hot"]), ("juice", ["sweet", "fresh"])]:
    for q in qs:
        say_be(thing, q, "a-" + q, next_form(SHORT), the=True)
jobs = ["teacher", "doctor", "student", "farmer", "driver", "nurse"]
for i, (name, p) in enumerate(people):
    for k in (0, 1, 3):
        job = jobs[(i + k) % len(jobs)]
        say_be(name, "a " + job, "n-" + job, next_form(SHORT))

for text, m in [
    ("I eat rice.", meaning("v-eat", {"agent": "self", "theme": "t-rice"})),
    ("I drink tea.", meaning("v-drink", {"agent": "self", "theme": "t-tea"})),
    ("I like music.", meaning("v-like", {"agent": "self", "theme": "t-music"})),
    ("I do not want soup.", meaning("v-want", {"agent": "self", "theme": "t-soup"}, polarity="negative")),
    ("I live in Ottawa.", meaning("v-live", {"agent": "self", "location": "c-ottawa"})),
    ("I gave bread to Tom.", meaning("v-give", {"agent": "self", "theme": "t-bread", "recipient": "p-tom"}, tense="past")),
    ("I will cook rice for Sara.", meaning("v-cook", {"agent": "self", "theme": "t-rice", "beneficiary": "p-sara"}, tense="future")),
    ("I am happy.", meaning("a-happy", {"subject": "self"})),
    ("I am not tired.", meaning("a-tired", {"subject": "self"}, polarity="negative")),
    ("I was hungry.", meaning("a-hungry", {"subject": "self"}, tense="past")),
    ("I am a student.", meaning("n-student", {"subject": "self"})),
    ("You eat bread.", meaning("v-eat", {"agent": "listener", "theme": "t-bread"})),
    ("You drink milk.", meaning("v-drink", {"agent": "listener", "theme": "t-milk"})),
    ("Do you like tea?", meaning("v-like", {"agent": "listener", "theme": "t-tea"}, act="ask")),
    ("Do you want water?", meaning("v-want", {"agent": "listener", "theme": "t-water"}, act="ask")),
    ("You may buy fish.", meaning("v-buy", {"agent": "listener", "theme": "t-fish"}, modality="possible")),
    ("You live in Dhaka.", meaning("v-live", {"agent": "listener", "location": "c-dhaka"})),
    ("You sent a letter to Mina.", meaning("v-send", {"agent": "listener", "theme": "t-letter", "recipient": "p-mina"}, tense="past")),
    ("You are kind.", meaning("a-kind", {"subject": "listener"})),
    ("Are you busy?", meaning("a-busy", {"subject": "listener"}, act="ask")),
    ("You are a teacher.", meaning("n-teacher", {"subject": "listener"})),
]:
    lesson(text, m)

# Release 1.1.2 (maths, science) and 1.1.1 (geography) add facts that are certain and uncontroversial, after the
# rows before them, so every older id stays the same. Countries whose capital or continent is disputed or shared
# (two capitals, a seat of government apart from the capital, a country on two continents) are left out on purpose.
maths += [("squared", str(n), str(n * n)) for n in range(16, 21)] + [("square-root", str(n * n), str(n)) for n in range(13, 21)]
maths += [("cubed", str(n), str(n ** 3)) for n in (11, 12)]
maths += [("factorial", str(n), str(f)) for n, f in [(0, 1), (1, 1), (2, 2), (3, 6), (4, 24), (5, 120), (6, 720)]]
maths += [("member", "496", "perfect-number")]
for name, symbol, number in [("lithium", "Li", 3), ("beryllium", "Be", 4), ("boron", "B", 5), ("fluorine", "F", 9), ("titanium", "Ti", 22),
                             ("chromium", "Cr", 24), ("manganese", "Mn", 25), ("cobalt", "Co", 27), ("nickel", "Ni", 28), ("zinc", "Zn", 30),
                             ("tin", "Sn", 50), ("iodine", "I", 53), ("platinum", "Pt", 78), ("uranium", "U", 92)]:
    science += [("chemical-symbol", name, symbol), ("atomic-number", name, str(number))]
for country, capital, cont in [("afghanistan", "kabul", "asia"), ("malaysia", "kuala-lumpur", "asia"), ("syria", "damascus", "asia"),
                               ("belarus", "minsk", "europe"), ("moldova", "chisinau", "europe"), ("north-macedonia", "skopje", "europe"),
                               ("libya", "tripoli", "africa"), ("belize", "belmopan", "north-america")]:
    geo += [("member", country, "country"), ("capital-of", capital, country), ("located-in", country, cont)]


# ---------------------------------------------------------------- documents and money (PDFBrick's part)
# What everyday documents are, what each one holds, what their words mean and what they are for; Canada first, with
# Bangladesh where it differs. Kinds of documents, their parts, short forms, opposites, uses and plain meanings.
DOC_KINDS = {
  "financial-document": ["invoice", "receipt", "bill", "bank-statement", "credit-card-statement", "quote", "estimate",
                         "purchase-order", "credit-note", "debit-note", "pay-stub", "pay-slip", "tax-return", "tax-slip", "budget", "expense-report"],
  "legal-document": ["contract", "lease", "will", "power-of-attorney", "deed", "non-disclosure-agreement", "terms-of-service", "warranty"],
  "identity-document": ["passport", "drivers-licence", "birth-certificate", "national-id-card", "permanent-resident-card", "visa"],
  "insurance-document": ["insurance-policy", "insurance-claim", "certificate-of-insurance"],
  "work-document": ["resume", "cover-letter", "offer-letter", "employment-letter", "reference-letter", "timesheet", "report", "memo", "meeting-minutes"],
}
docs = []
for kind, members in DOC_KINDS.items():
    docs += [("member", m, kind) for m in members] + [("subclass", kind, "document")]
docs += [("subclass", "lease", "contract"), ("subclass", "non-disclosure-agreement", "contract"), ("subclass", "bill", "invoice"),
         ("subclass", "pay-slip", "pay-stub"), ("subclass", "estimate", "quote")]
DOC_PARTS = {
  "invoice": ["invoice-number", "invoice-date", "due-date", "seller", "buyer", "line-items", "subtotal", "tax", "total", "amount-due", "payment-terms"],
  "receipt": ["date-of-purchase", "seller", "items", "total", "amount-paid", "payment-method"],
  "pay-stub": ["pay-period", "gross-pay", "deductions", "net-pay", "year-to-date-totals", "employer", "employee"],
  "lease": ["landlord", "tenant", "rent", "security-deposit", "term", "start-date", "end-date", "rules"],
  "insurance-policy": ["policy-number", "insured", "premium", "deductible", "coverage", "coverage-limit", "exclusions", "policy-period"],
  "bank-statement": ["account-number", "statement-period", "opening-balance", "closing-balance", "deposits", "withdrawals", "fees"],
  "quote": ["price", "valid-until", "scope-of-work", "seller"],
  "contract": ["parties", "terms", "signatures", "start-date", "end-date", "termination-clause"],
  "passport": ["passport-number", "nationality", "date-of-birth", "issue-date", "expiry-date", "photo"],
  "resume": ["contact-details", "work-experience", "education", "skills"],
}
for doc, parts in DOC_PARTS.items():
    docs += [("part-of", p, doc) for p in parts]
docs += [("stands-for", a, b) for a, b in [
  ("po", "purchase-order"), ("apr", "annual-percentage-rate"), ("ytd", "year-to-date"),
  ("gst", "goods-and-services-tax"), ("hst", "harmonized-sales-tax"), ("pst", "provincial-sales-tax"), ("qst", "quebec-sales-tax"),
  ("vat", "value-added-tax"), ("cpp", "canada-pension-plan"), ("ei", "employment-insurance"), ("cra", "canada-revenue-agency"),
  ("rrsp", "registered-retirement-savings-plan"), ("tfsa", "tax-free-savings-account"), ("resp", "registered-education-savings-plan"),
  ("sin", "social-insurance-number"), ("nsf", "non-sufficient-funds"), ("eft", "electronic-funds-transfer"), ("pad", "pre-authorized-debit"),
  ("iban", "international-bank-account-number"), ("swift", "society-for-worldwide-interbank-financial-telecommunication"),
  ("nda", "non-disclosure-agreement"), ("tos", "terms-of-service"), ("cv", "curriculum-vitae"), ("eta", "estimated-time-of-arrival"),
  ("asap", "as-soon-as-possible"), ("fyi", "for-your-information"), ("tbd", "to-be-determined"),
  ("cod", "cash-on-delivery"), ("pin", "personal-identification-number"),
  ("tin", "taxpayer-identification-number"), ("nbr", "national-board-of-revenue"), ("bin", "business-identification-number")]]
docs += [("opposite", a, b) for a, b in [("gross", "net"), ("debit", "credit"), ("income", "expense"), ("asset", "liability"),
  ("deposit", "withdrawal"), ("paid", "unpaid"), ("buyer", "seller"), ("landlord", "tenant"), ("employer", "employee"),
  ("profit", "loss"), ("refund", "charge"), ("signed", "unsigned"), ("original", "copy"), ("draft", "final")]]
docs += [("used-for", a, b) for a, b in [
  ("invoice", "asking-to-be-paid"), ("receipt", "proving-a-payment"), ("quote", "giving-a-price-before-the-work"),
  ("purchase-order", "ordering-from-a-seller"), ("credit-note", "lowering-what-is-owed-on-an-invoice"),
  ("pay-stub", "showing-what-you-earned-and-what-was-taken-off"), ("bank-statement", "listing-money-in-and-out-of-an-account"),
  ("lease", "renting-a-home-or-space"), ("contract", "setting-what-each-side-agrees-to-do"), ("warranty", "fixing-or-replacing-a-faulty-product"),
  ("insurance-policy", "paying-for-losses-it-covers"), ("tax-return", "telling-the-government-your-income-and-tax"),
  ("resume", "applying-for-a-job"), ("cover-letter", "introducing-yourself-for-a-job"), ("power-of-attorney", "letting-someone-act-for-you"),
  ("will", "saying-who-gets-what-after-you-die"), ("passport", "travelling-between-countries"), ("timesheet", "recording-hours-worked"),
  ("pdf", "sharing-a-document-that-looks-the-same-everywhere"), ("signature", "agreeing-to-a-document"), ("notary", "witnessing-signatures")]]
docs += [("means", a, b) for a, b in [
  ("amount-due", "what-is-still-owed"), ("balance", "what-is-left-after-payments"), ("subtotal", "the-total-before-tax-and-fees"),
  ("gross-pay", "pay-before-anything-is-taken-off"), ("net-pay", "pay-after-tax-and-deductions"), ("deduction", "an-amount-taken-off"),
  ("premium", "what-you-pay-for-insurance"), ("deductible", "what-you-pay-yourself-before-insurance-pays"),
  ("coverage-limit", "the-most-insurance-will-pay"), ("exclusion", "something-a-policy-does-not-cover"),
  ("security-deposit", "money-held-against-damage-or-unpaid-rent"), ("due-date", "the-last-day-to-pay-without-being-late"),
  ("overdue", "not-paid-by-the-due-date"), ("late-fee", "a-charge-for-paying-after-the-due-date"), ("interest", "a-charge-for-borrowing-money"),
  ("principal", "the-amount-borrowed-before-interest"), ("prorated", "charged-only-for-the-part-of-the-period-used"),
  ("refund", "money-paid-back"), ("chargeback", "a-payment-reversed-by-the-bank"), ("arrears", "payments-that-are-late-and-still-owed"),
  ("invoice-number", "the-number-that-names-one-invoice"), ("payment-terms", "when-and-how-an-invoice-must-be-paid"),
  ("expiry-date", "the-last-day-it-is-valid"), ("valid-until", "the-last-day-an-offer-holds"), ("term", "how-long-an-agreement-lasts"),
  ("tenant", "the-person-who-rents"), ("landlord", "the-person-who-rents-it-out"), ("guarantor", "someone-who-pays-if-you-cannot"),
  ("lien", "a-claim-on-property-until-a-debt-is-paid"), ("void", "of-no-effect"), ("draft", "not-yet-final"),
  ("version", "one-state-of-a-document-over-time"), ("redact", "hide-private-parts-of-a-document-for-good"),
  ("watermark", "faint-text-or-image-over-a-page"), ("ocr", "reading-text-from-a-picture-of-a-page"),
  ("net-30", "payment-due-30-days-after-the-invoice-date")]]

# ---- foundations-money (LifeThrift's part): everyday money words, short forms, and how shops show up on statements.
# Canada first; the US, the UK, Bangladesh and India where they differ. Kinds of shop only, no shop names (the rule
# for every package: no product or company names); which shop is which kind is the app's own table (LifeThrift). No figures that change by year: those are in
# src/money-rules.json, each with its year and source, and the money maths stays in the app (Host.money).
life = []
life += [("subclass", k, "merchant") for k in ["grocery-store", "pharmacy", "gas-station", "restaurant", "food-delivery-app",
  "ride-hailing-app", "public-transit", "phone-and-internet-provider", "subscription-service", "utility-company",
  "airline", "railway", "bus-line", "retailer", "online-marketplace", "money-transfer-service", "payment-app",
  "liquor-store", "convenience-store"]]
life += [("stands-for", a, b) for a, b in [
  ("fhsa", "first-home-savings-account"), ("acb", "adjusted-cost-base"), ("noa", "notice-of-assessment"),
  ("ympe", "years-maximum-pensionable-earnings"), ("lift", "low-income-individuals-and-families-tax-credit"),
  ("ohp", "ontario-health-premium"), ("rrif", "registered-retirement-income-fund"), ("gic", "guaranteed-investment-certificate"),
  ("etf", "exchange-traded-fund"), ("heloc", "home-equity-line-of-credit"), ("cdic", "canada-deposit-insurance-corporation"),
  ("ccb", "canada-child-benefit"), ("oas", "old-age-security"), ("upi", "unified-payments-interface"),
  ("mfs", "mobile-financial-services"), ("fx", "foreign-exchange"), ("atm", "automated-teller-machine"),
  ("cad", "canadian-dollar"), ("usd", "united-states-dollar"), ("bdt", "bangladeshi-taka"), ("inr", "indian-rupee"),
  ("gbp", "pound-sterling"), ("eur", "the-euro")]]
life += [("member", c, "currency") for c in ["canadian-dollar", "united-states-dollar", "bangladeshi-taka", "indian-rupee", "pound-sterling", "the-euro"]]
life += [("member", a, "registered-account") for a in ["registered-retirement-savings-plan", "tax-free-savings-account",
  "first-home-savings-account", "registered-education-savings-plan", "registered-retirement-income-fund"]]
life += [("subclass", "registered-account", "savings-account-type")]
life += [("member", a, "tax-slip") for a in ["t4", "t4a", "t5", "t3", "t4fhsa", "t4rsp", "t5008"]]
life += [("used-for", a, b) for a, b in [
  ("t4", "reporting-employment-income"), ("t5", "reporting-investment-income"), ("t3", "reporting-trust-income"),
  ("t4fhsa", "reporting-fhsa-contributions-and-withdrawals"), ("t4rsp", "reporting-rrsp-withdrawals"),
  ("t5008", "reporting-securities-sold"), ("notice-of-assessment", "showing-what-the-cra-assessed-and-your-rrsp-room"),
  ("budget", "planning-what-to-spend"), ("emergency-fund", "covering-a-sudden-cost-without-borrowing"),
  ("sinking-fund", "saving-ahead-for-a-known-cost"), ("first-home-savings-account", "saving-for-a-first-home"),
  ("tax-free-savings-account", "growing-savings-without-tax-on-the-growth"),
  ("registered-retirement-savings-plan", "saving-for-retirement-with-a-tax-deduction-now")]]
life += [("opposite", a, b) for a, b in [("inflow", "outflow"), ("needs", "wants"), ("fixed-cost", "variable-cost"),
  ("tax-deduction", "tax-credit"), ("marginal-tax-rate", "average-tax-rate"), ("capital-gain", "capital-loss"),
  ("surplus", "deficit"), ("lump-sum", "instalments")]]
life += [("means", a, b) for a, b in [
  ("compounding", "earning-interest-on-earlier-interest"), ("amortization", "paying-a-loan-off-in-steady-payments-over-time"),
  ("net-worth", "what-you-own-minus-what-you-owe"), ("cash-flow", "money-in-minus-money-out-over-a-period"),
  ("emergency-fund", "money-kept-aside-for-surprises"), ("sinking-fund", "money-set-aside-a-little-at-a-time-for-a-known-cost"),
  ("envelope-budgeting", "giving-each-dollar-a-job-before-spending-it"), ("rollover", "unspent-budget-carried-into-next-month"),
  ("remittance", "money-sent-to-family-in-another-country"), ("mid-market-rate", "the-exchange-rate-before-any-markup"),
  ("exchange-margin", "the-hidden-markup-on-an-exchange-rate"), ("capital-gain", "selling-for-more-than-you-paid"),
  ("capital-loss", "selling-for-less-than-you-paid"), ("adjusted-cost-base", "what-you-paid-in-all-for-an-investment-including-fees"),
  ("superficial-loss", "a-loss-not-allowed-because-you-bought-back-within-30-days"),
  ("dividend-gross-up", "raising-a-dividend-on-paper-before-the-dividend-credit"),
  ("marginal-tax-rate", "the-tax-on-your-next-dollar"), ("average-tax-rate", "total-tax-divided-by-total-income"),
  ("tax-bracket", "a-band-of-income-taxed-at-one-rate"), ("tax-deduction", "lowering-the-income-tax-is-worked-out-on"),
  ("tax-credit", "lowering-the-tax-itself"), ("refundable-tax-credit", "a-credit-paid-to-you-even-with-no-tax-owing"),
  ("contribution-room", "how-much-you-may-still-put-in-a-registered-account"),
  ("over-contribution", "putting-in-more-than-your-room-allows"), ("reconcile", "checking-your-records-match-the-statement"),
  ("statement-balance", "what-the-card-statement-says-you-owe"), ("minimum-payment", "the-least-you-must-pay-to-avoid-a-late-fee"),
  ("split-transaction", "one-payment-shared-across-categories"), ("account-transfer", "moving-money-between-your-own-accounts"),
  ("recurring-payment", "a-payment-that-repeats-on-a-schedule"), ("credit-utilization", "how-much-of-your-credit-limit-you-are-using"),
  ("inflation", "prices-rising-over-time"), ("lakh", "one-hundred-thousand"), ("crore", "ten-million"),
  ("needs", "costs-you-cannot-skip"), ("wants", "costs-you-could-skip"), ("fixed-cost", "a-cost-that-is-the-same-each-time"),
  ("variable-cost", "a-cost-that-changes-each-time")]]

os.makedirs("education", exist_ok=True)
packages = [
    pkg("foundations-maths", "Numbers, shapes and measures", "maths", F(maths), release="1.1.2"),
    pkg("foundations-time", "Days, months, seasons and units of time", "time", F(time), release="1.1.1"),
    pkg("foundations-logic", "Valid forms, fallacies and connectives", "logic", F(logic), release="1.1.1"),
    pkg("foundations-science", "Planets, matter and living things", "science", F(science), ["foundations-maths"], science_laws, release="1.1.2"),
    pkg("foundations-geography", "Continents, oceans, countries and capitals", "geography", F(geo), release="1.1.1"),
    pkg("foundations-computing", "Hardware, software, data and units", "computing", F(computing), ["foundations-maths"]),
    pkg("foundations-common-sense", "Everyday knowledge", "common-sense", F(common), release="1.1.1"),
    pkg("foundations-english", "English sentences with their meanings", "english", [], release="1.0.1", language=english),
    pkg("foundations-documents", "Everyday documents, money words and what they mean", "documents", F(docs), release="1.0.0"),
    pkg("foundations-money", "Money words, accounts and tax slips", "money", F(life), release="1.0.0"),
]
for p in packages:
    with open(f"education/{p['id']}.json", "w") as f: json.dump(p, f, indent=1); f.write("\n")
print(sum(len(p["facts"]) for p in packages), "facts and", sum(len(p.get("language", [])) for p in packages), "lessons in", len(packages), "packages")
