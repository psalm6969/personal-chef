"""Import clearly structured Russian recipe pages gathered from Wikimedia."""
import html
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parents[1] / "data" / "catalog-sources"
HEADING = re.compile(r"(?m)^={2,}\s*([^=\n]+?)\s*={2,}\s*$")
MEASURE = re.compile(
    r"(\d+(?:[.,]\d+)?(?:/\d+)?)(?:\s*[—–-]\s*\d+(?:[.,]\d+)?)?\s*"
    r"(кг|грамм\w*|г|мл|литр\w*|л|шт\.?|штук\w*|зубчик\w*|стакан\w*|"
    r"ч\.\s*л\.?|ст\.\s*л\.?|чайн\w*\s*лож\w*|столов\w*\s*лож\w*|щепот\w*|пуч\w*)(?![а-яё])",
    re.I,
)
SOURCE = "https://ru.wikibooks.org/w/index.php?oldid="

def clean(value):
    value = re.sub(r"<!--.*?-->|<ref\b[^>]*>.*?</ref>|<ref\b[^>]*/>", "", value, flags=re.S)
    value = re.sub(r"\[\[(?:Файл|File|Изображение|Категория|Category):[^\]]+\]\]", "", value, flags=re.I)
    value = re.sub(r"\[\[(?:[^|\]]+\|)?([^|\]]+)\]\]", r"\1", value)
    value = re.sub(r"\[https?://\S+\s+([^\]]+)\]", r"\1", value)
    value = re.sub(r"\{\{[^{}]*\}\}|<[^>]+>", "", value)
    return " ".join(html.unescape(value.replace("'''", "").replace("''", "")).split())

def field(value, name):
    match = re.search(r"(?im)^\s*\|\s*" + name + r"\s*=\s*([^\n|}]+)", value)
    return clean(match.group(1)) if match else ""

def prep_minutes(field_value):
    numbers = re.findall(r"(\d+(?:[.,]\d+)?)\s*(час\w*|ч\.?|мин\w*)", field_value, re.I)
    if numbers:
        return round(sum(float(number.replace(",", ".")) * (60 if unit.lower().startswith("ч") else 1)
                         for number, unit in numbers))
    return int(field_value) if field_value.isdecimal() else 0

def find_sections(text):
    headings = list(HEADING.finditer(text))
    for index, heading in enumerate(headings):
        end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
        yield heading.group(1).lower(), text[heading.end():end]

def parse_ingredient(line):
    line = clean(line).strip(" *#;:—–-")
    if not line:
        return None
    match = MEASURE.search(line)
    if match:
        value, unit = match.groups()
        parts = value.replace(",", ".").split("/")
        if len(parts) > 1 and float(parts[1]) == 0:
            return None
        amount = float(parts[0]) / (float(parts[1]) if len(parts) > 1 else 1)
        name = (line[:match.start()] + line[match.end():]).strip(" ,.—–-")
        unit = next((label for prefix, label in [
            ("кг", "кг"), ("г", "г"), ("мл", "мл"), ("л", "л"), ("шт", "шт."),
            ("зуб", "зубчик"), ("стак", "стакан"), ("ч", "ч. л."),
            ("ст", "ст. л."), ("щеп", "щепотка"), ("пуч", "пучок"),
        ] if unit.lower().startswith(prefix)), unit)
        if name and amount > 0:
            return {"name": name, "amount": amount, "unit": unit}
    piece = re.match(r"^(\d+)\s+(.+)$", line)
    if piece and int(piece[1]) > 0 and re.match(r"^[а-яё]", piece[2], re.I):
        return {"name": piece[2], "amount": int(piece[1]), "unit": "шт."}
    return {"name": line, "amount": None, "unit": ""}

def parse(page):
    text = page["text"]
    if not page["title"].startswith("Рецепт:") or "/" in page["title"] or not page["rev"]:
        return None
    name = page["title"].split(":", 1)[1]
    raw_category = field(text, r"Категория").lower()
    if re.search(r"напит|коктейл|соу[сc]|заготов|варень|крем|десерт|сладк|кондитер", raw_category):
        return None
    category = "breakfast" if re.search(r"завтрак|каш|блин|сырник|омлет|яичниц|гренк|олад", raw_category + " " + name.lower()) else "main"
    minutes = prep_minutes(field(text, r"(?:Время|Время приготовления)"))
    match = re.search(r"\d+", field(text, r"Порций"))
    if not match or not 1 <= int(match[0]) <= 24 or not 0 < minutes <= 720:
        return None
    sections = list(find_sections(text))
    raw_ingredients = next((body for label, body in sections if re.match(r"ингредиент|состав|продукт", label)), "")
    raw_steps = next((body for label, body in sections if re.search(r"приготовлен|кулинарн.*рецепт|инструкци", label)), "")
    if re.search(r"(?m)^\s*\d+\)\s", raw_ingredients):
        return None
    ingredients = [parse_ingredient(line) for line in raw_ingredients.splitlines() if re.match(r"^\s*[*#;]", line)]
    ingredients = [item for item in ingredients if item]
    steps = [clean(line).strip(" *#;") for line in raw_steps.strip().splitlines() if not line.lstrip().startswith("[[")]
    steps = [step for step in steps if len(step) >= 15]
    if len(ingredients) < 2 or not steps or not any(item["amount"] is not None for item in ingredients):
        return None
    cuisine = re.findall(r"\[\[Категория:([^|\]\n]+ кухня)", text, re.I)
    return {"id": "wiki:" + str(page["rev"]), "name": name, "cuisine": cuisine[0] if cuisine else "",
            "minutes": minutes, "servings": int(match[0]), "category": category, "cook": False,
            "ingredients": ingredients, "steps": steps, "url": SOURCE + str(page["rev"])}

def main():
    pages = json.loads((BASE / "wikibooks-source.json").read_text(encoding="utf-8"))
    recipes = [recipe for page in pages if (recipe := parse(page))]
    (BASE / "wikibooks-recipes.json").write_text(json.dumps(recipes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(recipes)} structured recipes from {len(pages)} pages")

if __name__ == "__main__":
    main()
