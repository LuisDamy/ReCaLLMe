"""Try the LLM steps on one file, from the command line.

    python scripts/try_llm.py samples/demo/lambda-quick.jpg
    python scripts/try_llm.py samples/pdf/pipeline-slides.pdf --count 10

Prints the text that was read, then the cards, with timings.
A file already processed comes from the cache (.cache/) and takes ~0 s.
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from llm import config, generate_cards, read_file  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("file", help="an image, a PDF, a .txt or a .md file")
    parser.add_argument("--count", type=int, default=6, help="how many cards (default 6)")
    args = parser.parse_args()

    path = Path(args.file)
    print(f"Model server: {config.LLM_BASE_URL}")
    print(f"Models: vision={config.VISION_MODEL}  text={config.TEXT_MODEL}\n")

    start = time.time()
    text = read_file(path.name, path.read_bytes())
    read_seconds = time.time() - start
    print(f"=== 1. READ  ({read_seconds:.1f} s) ===\n{text}\n")

    start = time.time()
    cards = generate_cards(text, args.count)
    print(f"=== 2. GENERATE  ({time.time() - start:.1f} s, {len(cards)} cards) ===")
    for number, card in enumerate(cards, start=1):
        print(f"\n{number}. [{card.type}] {card.question}")
        for option in card.options:
            print(f"     {'*' if option == card.answer else '-'} {option}")
        if card.type == "flashcard":
            print(f"     -> {card.answer}")
        if card.explanation:
            print(f"     ({card.explanation})")


if __name__ == "__main__":
    main()
