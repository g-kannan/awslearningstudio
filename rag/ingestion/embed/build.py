"""Build dist/embed.zip for upload in the Lambda console. Run: python build.py"""

import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKAGE = HERE / "dist" / "package"


def main() -> None:
    shutil.rmtree(PACKAGE, ignore_errors=True)
    subprocess.run(
        ["uv", "pip", "install", "--quiet", "--python-version", "3.13",
         "--target", str(PACKAGE), "-r", str(HERE / "requirements.txt")],
        check=True,
    )
    shutil.copy(HERE / "lambda_function.py", PACKAGE)
    print(shutil.make_archive(str(HERE / "dist" / "embed"), "zip", PACKAGE))


if __name__ == "__main__":
    main()
