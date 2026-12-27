#!/usr/bin/env python3
"""배포 주소를 인자로 받아 canonical / og:url / og:image / twitter:image / sitemap / robots 의
상대·플레이스홀더 주소를 절대 주소로 바꿉니다.
사용법: python3 tools/set_domain.py https://username.github.io/biz-calculators
"""
import re
import sys
from pathlib import Path

if len(sys.argv) < 2:
    print("사용법: python3 tools/set_domain.py https://내주소")
    sys.exit(1)

base = sys.argv[1].rstrip("/")
root = Path(__file__).resolve().parent.parent

for name in ["index.html", "delivery.html", "delivery-compare.html", "baemin-fee.html", "vat-reserve.html", "simplified-vs-general.html", "labor.html", "parttime-under15.html", "severance-leave.html", "installment.html", "404.html"]:
    f = root / name
    if not f.exists():
        continue
    text = f.read_text(encoding="utf-8")
    rel = "" if name == "index.html" else name
    url = base + ("/" + rel if rel else "/")

    text = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), text)
    text = re.sub(r'(<meta property="og:url" content=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), text)
    text = re.sub(
        r'(<meta property="og:image" content=")[^"]*(")',
        lambda m: m.group(1) + base + "/assets/img/og-image.png" + m.group(2),
        text,
    )
    text = re.sub(
        r'(<meta name="twitter:image" content=")[^"]*(")',
        lambda m: m.group(1) + base + "/assets/img/og-image.png" + m.group(2),
        text,
    )
    f.write_text(text, encoding="utf-8")

for name in ["sitemap.xml", "robots.txt"]:
    f = root / name
    if f.exists():
        f.write_text(f.read_text(encoding="utf-8").replace("__SITE_URL__", base), encoding="utf-8")

print("적용 완료:", base)
