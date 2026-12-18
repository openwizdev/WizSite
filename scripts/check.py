from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from functools import cache, lru_cache
from hashlib import sha256
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path
import gzip
import json
import os
import re
import subprocess
import sys
import urllib.parse
from xml.etree import ElementTree
from urllib.parse import unquote, urljoin, urlsplit
import font_chars

ROOT = Path(__file__).resolve().parents[1]
TODO_RUN = (
    ('Where should tasks live?', 'One list for now.', 'Keep completed tasks visible?', 'Yes, greyed out.'),
    ('Problem Statement', 'As a user, I want an empty task to be refused', 'todo-demo.tasks.v1', 'Out of Scope'),
    ('openwizdev.github.io/todo-demo',),
)
TODO_APP = '/art/todo-app.webp'
MARKET_SPRITES = {
    'art/wiz/wiz-blue-cut.webp': '3e67b81f747031fc959a7135699be14dc02b48aacb8de3fff6c37ff4f9ef60dd',
    'art/wiz/wiz-cream-cut.webp': '834c1f878c44d08504a8d19f4e92b0678e138628a58ffedd2bb90da5497cd5a4',
    'art/wiz/wiz-crimson-cut.webp': '7eb68cffa7aedd28435d8bf8aa0c5fd3d2710aba11792bdf0840728b9106fca6',
    'art/wiz/wiz-emerald-cut.webp': '99e1b37efe5eceab1286be65b88ef821d509350a2c0c613d6389fba9f9535c37',
    'art/wiz/wiz-purple-cut.webp': '448b3dd4e2de396f63a621565144546acb1f24514dc0a2b4b25297c01926ee36',
    'art/wiz/wiz-terracotta-cut.webp': 'aca17a72beb94ae252572c26092e9a46843f6a93208ac6f94aef9f0392b2b639',
}
ART_HASHES = {
    **MARKET_SPRITES,
    'art/era-2-grill.webp': 'efaf213c3f389c8feb2f9d0436e94b1f9241d0ecf3cc3e793385d34f11cd11dd',
    'art/factory-hero.webp': '2e6b9fc22b772589a9865afab9cfd0149fc16bbe7092b9a8de8a94b235f76383',
    'art/family-01.webp': '14532efb522eb7129ced9e1093f4b0321b1f00459301f059f2d9b5a8c2a7161f',
    'art/family-02.webp': '0c64fa6a32853b694b7c2b09c2f8a2d296ca878c464b57ba9d0aae101aed81d2',
    'art/family-03.webp': 'f7aa428b6d3961c0e6530898cb1bfaf1c74c81d6f4b3f23a1eb888dca5c1b40c',
    'art/family-04.webp': '38eaba2fc285d05ae6c530724c63934b0c661a0912f8cf20e351d71db706bab4',
    'art/family-05.webp': '534d0b861f5f3407b4989b9f24b9a37cce1dac94531873068d7ef81f4a855224',
    'art/family-06.webp': '25fd341648787216c64f9f5052400a170cb351654a2f1f77ad614ff6e6cb48fd',
    'art/family-07.webp': '273be7e2be6dc67e7913967e6381451dd839d273855b778b2bc2b82177ff0a71',
    'art/family-08.webp': '89ec3bea0d430424239d5aefd52f94762e4d4e589e5a3bddd14f01e04d40522f',
    'art/family-09.webp': 'd65ee1ff0844408b4dec17ed96e6d5e631d874828406000d364f7a088b8b4f75',
    'art/family-10.webp': '9ae6ba5adc0cef5b7abd9007d99261a4e65cf130df5f175376f79fa53342e34f',
    'art/family-11.webp': '3a37702058088886b72330737dce7c45724eeb29ff15300cf682f1ac686b9327',
    'art/family-12.webp': '509d80e2a4f529771deaafb8e7524f55a4fa2086016559e76803054f6102aa18',
    'art/fleet-frames.webp': 'b83fc71f7a51651c91095802a655cd77fcda686285e3eabb6109644b16121fb8',
    'art/hero-astronaut-frames.webp': '41813d81fa385406cd022bbc76a483bcd565a2392ef9a3d4e74c50c607e8aeb1',
    'art/hero-cave-frames.webp': 'dde349b01d974b3101f2838b31d63a712b98483d3a050ce4494886fc1e483437',
    'art/hero-cave.webp': 'ec65d3561e29f0b12a54117023ea39371fb7aa1a975a05bf6b8480e65302e28e',
    'art/hero-renaissance-frames.webp': '04192a312129777ab9b4ee43ea632d04c6b725938b6feb7d134db4fcfdfd4cec',
    'art/hero-samurai-frames.webp': '3a6eef42bfd2fc6f7b8e847d4355d75c283425a274b5fb9c95c3404f580725c5',
    'art/hero-steam-frames.webp': '20f057c963be16ebc3cabbf1d2ab849e2e8144d29a3e419344a867eef2c41f3c',
    'art/todo-spec.mp4': '3326385f658f92ec4d0cea3d8da0f1f4590f9433b2df59f4539380faeaeecc66',
    'art/todo-spec-poster.webp': '94a69b2033a98e4ae6663b61bf9f0af0ba06d5a4d4d28aa4b46247570cac5b72',
    'art/todo-spec.vtt': '47e9ffb41081dd72f541110c43312521a8dd92f1c8e58c11092ecd0daa74eee2',
    'art/todo-app.webp': 'ccc5be87687b1d4ac387cfb623033c0f567890cfe73570f8e4d4bb4b8a81de54',
    'art/drivers-d-sea.webp': 'f2699bd8fe4763993a492dfac2bdbfc3eae46ec33bae0ab74127ad6ebc6a6285',
    'art/drivers-d-ship.webp': '885dd800aae2e75d45f2b88e1e69232bbf987df44beec9fa8070d4354b64cd04',
    'art/drivers-c-boat.webp': '39fd43d08aa36bce84e964699d493a03af090499a63dffbfaa43e61804b7e1ef',
    'art/moments-sea.webp': '903adfdf5e77c61d49bbbfba6b5aa7942a45a12293dbce40cf04175949d1fbb7',
    'art/drivers-c-boat-1200.avif': '5c49b9c25ce422afa5773da974c1f396f2e0f54a759c46026774c5efaf0b7a32',
    'art/drivers-c-boat-1200.webp': 'e0f7d5f42765bd0c886c8917c06bf54d0c6f9766a37b9e3a340dcfa77f57e3ef',
    'art/drivers-c-boat-1672.avif': '89b7b8f8844cea6c6806b49d48e344583532b4805c8b22010fb6511b8c46e71e',
    'art/drivers-c-boat-800.avif': '28581a0186f94b307e7662e5d24117e8ab44d7bc50346b480fa2ddce23a49f70',
    'art/drivers-c-boat-800.webp': '38caf231287e7111f37c50dcc87036b6bd5e93155cf97fc7b8156baec57334f7',
    'art/drivers-d-sea-1536.avif': '533b15ed1c911ce55ec46449e1138f745c34ee5abcc163188163b7033f0413a8',
    'art/drivers-d-ship-1100.avif': '395477e51b54fecf70998c1a4a6e4a8bf879003411f5ca023691cf8ef9a9d2c9',
    'art/drivers-d-ship-800.avif': 'aab9bc386a9cba37c4df3f4ed92a065f18ebe232637da8b81caed12bf093ecf8',
    'art/drivers-d-ship-800.webp': '734e64357ace721f5f92cdac2229e305774030116969beeb053cdf1940ffedf8',
    'art/era-2-grill-1200.avif': '0fac1ed5cc376afd1ded06f96a8bd02e3704d59559f08a7db22046081bfa9bdf',
    'art/era-2-grill-1200.webp': '84337460eef59977a6f16deb0138111e40e1d584738e0d92b7dded3ceca7a40e',
    'art/era-2-grill-1672.avif': 'aed921cf396cf3917d213baebe408b8d96016979ad7a76c8694e1659de7819bb',
    'art/era-2-grill-800.avif': 'c738002ca629d5286e80cc09a8764f2fb8625df627d5a67db37a0fa9e7ed6224',
    'art/era-2-grill-800.webp': 'ab69e99e5dc9bbba9aff1b136ba55a395b77a6c2ac5f8516d73ce2894c9ed7f2',
    'art/era-2-grill-sq-480.avif': '4cfe13a861504ac8a7976566b88ddd5698144ce9d16ebf22d9ffd0cc5c9f6312',
    'art/era-2-grill-sq-480.webp': '1e23f855abf2ea8e3e49c7c218741b8586cd85dd0ba76f3fc627ae1901f8eb56',
    'art/era-2-grill-sq-940.avif': 'b6e45c2bb1280a9fdec7e475be8f2872c1a3f5759f612d519c363916d9a3d3be',
    'art/era-2-grill-sq-940.webp': '9d99ff47aca6a48c3bdbe3219d97d841b8f83c0cdfbd11bfd07cdcd16ca9ffc5',
    'art/moments-sea-1600.avif': '5bcadfc555f59c6fc8d5250b72c28541cf15ed7662446905ae41c58d1fc9e36f',
    'art/launch-video.mp4': '1e775d875b23a946346748cb62bd7853abc9dcf278f76addf0cf60136f8662dc',
    'art/launch-poster.webp': '2d27919d8cf70b2e4746b23eee605468f8308243452021e0418d021d8e2bfb3a',
    'art/launch-video.vtt': '591e52c30fb91d0afba1da4228e0240d08929c01e8291fe494102a1d76bfb4e4',
}
ART = set(ART_HASHES)
RETIRED_HERO_VARIANTS = 'art/era-2-grill-'
VARIANT = re.compile(r'(art/.+?)-(?:sq-)?\d+\.(?:avif|webp)')
VARIANTS = {name: f'{m[1]}.webp' for name in ART
            if not name.startswith(RETIRED_HERO_VARIANTS) and (m := VARIANT.fullmatch(name)) and f'{m[1]}.webp' in ART}
LANDING_EAGER = ('factory-plate',)
HOME_HERO_PLATE = 'art/factory-hero.webp'
HOME_HERO_DIMS = ('1344', '756')
HOME_HERO_MAX = 120_000
HOME_ART_BUDGET = 900_000
HOME_JS_GZIP_BUDGET = 15_360
HOME_BANNED_CLAIMS = re.compile(r'zero[- ]login|\bno login\b|saves money|\bvs\.?\s*claude\b|\$|%\s*cheaper', re.I)
HOME_BANNED_SIGNED = re.compile(r'\bsigned\b', re.I)
HOME_REQUIRED_COPY = (
    'Uses your existing logins',
    'verifiable run receipts',
    'Tracks usage, holds locks, and uses your existing local logins',
    'Claude Code · Codex · Cursor · or another coding agent',
)
ICON_HASHES = {
    'favicon.ico': '7b1652147d449f4003ce051d157fc9db68ae69d596b3b38f426be71efcca04b4',
    'apple-touch-icon.png': '86ba37a310f7640af172e1b64b5ac71c1f427f8a941f7c020c5040c19e4cc208',
    'brand/og.png': '4e976988aed9f9d5a37e4254165f6267aeb376d8749e05c0a280520c10df0c5a',
    'app/icon.ico': '33a21c61aa051f91475b46678bc0c4f537ab507273c088c4ed016d5ddce2b9cd',
    'app/icon-180.png': 'deb93ec39812c224c1470e2f1730f7f4ead7be3d27428a20a2a83284b77fbc2f',
    'app/icon-light-180.png': 'c5fd63e77a201a4d99ecabdf510104f38de66efa88404107e97945f7ee6b7a99',
    'app/icon-light-192.png': 'ead65f72e280345dda721269b1bfdb5bdd1cec676fce9073b51fc04d2c25f21f',
    'app/icon-light-512.png': 'cc6e0310da3b973b6a9e07f85311f1d556a395733dfae85de255c9bc1d708047',
}
SHARE_IMAGES = {
    name: (f"brand/og/cards/{name.removesuffix('.html')}.{pin['sha256'][:12]}.png", pin['sha256'])
    for name, pin in json.loads((ROOT / 'brand/og/manifest.json').read_text())['images'].items()
}
SHARE_IMAGE_PINS = dict(SHARE_IMAGES.values())
SHARE_META = re.compile(r'<meta (?:property="og:image(?::(?:alt|width|height))?"|name="twitter:image") content="[^"]*">')
DOC_HASHES = {
    'docs/evidence/5958/market-1440.png': 'd84cf13513754cc57aadc0434b0c34f6e1f776dedeacd99cec7282c8028484d1',
    'docs/evidence/5958/market-390.png': '26ecb6c4736d0b5786a52c287dab7e96c53e42c53eca7648689b54ceab2e59c6',
    'docs/driver-card-reference-desktop.png': 'bf0879a7f765ebd185ce1035ae05f97a0f070cd94ff5fa25fb2c0dcd7aa52e89',
    'docs/driver-card-reference-phone.png': '1bd72c9774a4bcc27ca7156d3ab6b44002325582af53974038116bcc8f9b7dfe',
    'docs/driver-card-reference.png': 'd90400079a6ec4787a48928541db2a0794fdc66a63305201d3f9119be24de812',
    'docs/evidence/speed/fonts/app-1280x800.png': 'db6128e1d62daf1112ca41246fd04665bcc0b3060b99192bbc66927ef6fb66cf',
    'docs/evidence/speed/fonts/app-390x844.png': 'c7f5f4c1ef45cb111f74bce6014f79aa07eb58c54c9a4a632a55847f5863d679',
    'docs/evidence/speed/fonts/changelog-1280x800.png': 'd88654b912dbd9c1320d6503e8ad165bf23b5a3a4c5d0d13e60586ba944735c3',
    'docs/evidence/speed/fonts/changelog-390x844.png': '20acd59b361c99356204b94b49b866357cb63e26cf6dc81907de520a638d066f',
    'docs/evidence/speed/fonts/crops-2x-before-after.png': '10b95c4c3a5b33891e8c8438ccf24318607844233ad3bbaf39841f247054123b',
    'docs/evidence/speed/fonts/drivers-1280x800.png': '3c2c1e5eb13268d12a73433908899c33e8014f5224b46a0571b32f1f6b2985c5',
    'docs/evidence/speed/fonts/drivers-390x844.png': 'b4dec2d7d53f6289f6c6b43f2acf36584d479a72b1d324a3dd772ff54c46ee42',
    'docs/evidence/speed/fonts/faq-1280x800.png': '14eb6772be2d15c72217ab61e0354409edfc00936d1de2b7adc677971dffb958',
    'docs/evidence/speed/fonts/faq-390x844.png': '3ba5a236de645fadb75f110ff1f49708beafcaeb9e510e2207fb719df5847150',
    'docs/evidence/speed/fonts/index-1280x800.png': '5090def78f9ecb1e3458fec0d6ec997117e22acaa4bbfdbccb2db1916b829331',
    'docs/evidence/speed/fonts/index-390x844.png': '0083e1e5532da23e6fdab84748e31c26eb476ab5ac0e2c293071e41c19e0d98a',
    'docs/evidence/speed/fonts/market-1280x800.png': '0a475febc2520ebb971230a6d07a95fe991562daef853c34a3051eba5c778cd4',
    'docs/evidence/speed/fonts/market-390x844.png': 'a183102af047c3fff12ad64437419255f0e3699e7545ca140d4c1b94f427b12e',
    'docs/evidence/speed/fonts/team-1280x800.png': '39341122e3a7f63eb6edc82f7be689f406fad216bf23d3e5fcff0eaa9e08cafd',
    'docs/evidence/speed/fonts/team-390x844.png': 'c1ba52e547ef48d4134271b1648bc8e67b6adf1ea6820165b90bc56e51d1267b',
    'docs/evidence/speed/speed-gsap-after-load/after-changelog-1280x800.png': 'df00b6386ab36c2919b583345fb218a2182526ae4fea93db5bd336f853e14851',
    'docs/evidence/speed/speed-gsap-after-load/after-changelog-390x844.png': 'a5418e5887e19336e540f579a538be4ca3a5262dbac0d0ba9a44e1c95d7c7318',
    'docs/evidence/speed/speed-gsap-after-load/after-drivers-1280x800.png': '6737672f20f0cda9b279e8356272e44a1b003ade2b7042f2f9117589f4b79be6',
    'docs/evidence/speed/speed-gsap-after-load/after-drivers-390x844.png': 'd674cc5a4f35f9668a35e13d3ed4f975208baa8d8455438179848817c19751a2',
    'docs/evidence/speed/speed-gsap-after-load/after-faq-1280x800.png': '011896b855c625e370688da3cfc3660c8813d98e9c58098ce4948bb3398d5783',
    'docs/evidence/speed/speed-gsap-after-load/after-faq-390x844.png': '78bfc111ae0b6a8620fe4d55ccb6c578a8bead6d5c5e9067a83ea91dda8f9817',
    'docs/evidence/speed/speed-gsap-after-load/after-landing-1280x800.png': 'b94a9e5b459786ea69641b97eec3a8c96cd17d2cdb41bf17fb7ba250ba00bc3c',
    'docs/evidence/speed/speed-gsap-after-load/after-landing-390x844.png': 'a31c02061e1665a0f7e153622a7b0ae870e3bd51daccc3092d98424db6f4c0e9',
    'docs/evidence/speed/speed-gsap-after-load/after-landing-footer-1280x800.png': 'b998f2b0129c4a654c305a522b718f290082ac37189f9e4e8fbafb20620acdcb',
    'docs/evidence/speed/speed-gsap-after-load/after-landing-footer-390x844.png': '8aa65f6a2504242122a3f31fc18f72a997e5a7565841c52d564990f39fdd8df8',
    'docs/evidence/speed/speed-gsap-after-load/after-market-1280x800.png': '43e471c6622425f860e9d132d96df2331110c79182368595bf97df59ac27f06c',
    'docs/evidence/speed/speed-gsap-after-load/after-market-390x844.png': '56d39c45cee590e6df6cf9bc729fe6166d5bb1801f8d028d669ce5534efce4a9',
    'docs/evidence/speed/speed-gsap-after-load/after-team-1280x800.png': 'deeca3ce6b20ca9afd723d4e0a9ef8f4672740c3ef830b79fb95f7d7dae2e7d7',
    'docs/evidence/speed/speed-gsap-after-load/after-team-390x844.png': '9ea9f03ac9bd2f344d6d10cc0296673ec18146c6226611bea79d0dff8340a5c3',
    'docs/evidence/speed/speed-gsap-after-load/before-changelog-1280x800.png': 'df00b6386ab36c2919b583345fb218a2182526ae4fea93db5bd336f853e14851',
    'docs/evidence/speed/speed-gsap-after-load/before-changelog-390x844.png': 'a5418e5887e19336e540f579a538be4ca3a5262dbac0d0ba9a44e1c95d7c7318',
    'docs/evidence/speed/speed-gsap-after-load/before-drivers-1280x800.png': '6737672f20f0cda9b279e8356272e44a1b003ade2b7042f2f9117589f4b79be6',
    'docs/evidence/speed/speed-gsap-after-load/before-drivers-390x844.png': 'd674cc5a4f35f9668a35e13d3ed4f975208baa8d8455438179848817c19751a2',
    'docs/evidence/speed/speed-gsap-after-load/before-faq-1280x800.png': '011896b855c625e370688da3cfc3660c8813d98e9c58098ce4948bb3398d5783',
    'docs/evidence/speed/speed-gsap-after-load/before-faq-390x844.png': '78bfc111ae0b6a8620fe4d55ccb6c578a8bead6d5c5e9067a83ea91dda8f9817',
    'docs/evidence/speed/speed-gsap-after-load/before-landing-1280x800.png': 'b94a9e5b459786ea69641b97eec3a8c96cd17d2cdb41bf17fb7ba250ba00bc3c',
    'docs/evidence/speed/speed-gsap-after-load/before-landing-390x844.png': 'a31c02061e1665a0f7e153622a7b0ae870e3bd51daccc3092d98424db6f4c0e9',
    'docs/evidence/speed/speed-gsap-after-load/before-landing-footer-1280x800.png': 'b998f2b0129c4a654c305a522b718f290082ac37189f9e4e8fbafb20620acdcb',
    'docs/evidence/speed/speed-gsap-after-load/before-landing-footer-390x844.png': '8aa65f6a2504242122a3f31fc18f72a997e5a7565841c52d564990f39fdd8df8',
    'docs/evidence/speed/speed-gsap-after-load/before-market-1280x800.png': '43e471c6622425f860e9d132d96df2331110c79182368595bf97df59ac27f06c',
    'docs/evidence/speed/speed-gsap-after-load/before-market-390x844.png': '56d39c45cee590e6df6cf9bc729fe6166d5bb1801f8d028d669ce5534efce4a9',
    'docs/evidence/speed/speed-gsap-after-load/before-team-1280x800.png': 'deeca3ce6b20ca9afd723d4e0a9ef8f4672740c3ef830b79fb95f7d7dae2e7d7',
    'docs/evidence/speed/speed-gsap-after-load/before-team-390x844.png': '9ea9f03ac9bd2f344d6d10cc0296673ec18146c6226611bea79d0dff8340a5c3',
    'docs/evidence/speed/speed-gsap-after-load/motion-footer-wave-390.png': '5d8f76138de2f6f68e7656c0cf15544ce494fb141f9b2f2c1b6bc5ad5eaed6c7',
    'docs/evidence/speed/speed-gsap-after-load/motion-hero-390.png': '07fc459d518ed9fe82187a32b4325779594672f208e10cabd83e9b45f151bf85',
    'docs/evidence/speed/speed-gsap-after-load/waterfall-390.png': 'd0a02240a419ea61e38eeb59ee76b29ee2d5624ecf97e8834e49c6131d2cc2b9',
}
VECTORS = ('favicon.svg', 'brand/openwiz-lockup.svg', 'app/mark.svg', 'app/icon.svg', 'app/icon-light.svg', 'app/wiz-reviewer.svg')
MARK, OLD_MARK = '#cfc6b8', '#2b2bff'
SITE_URL = 'https://openwiz.dev/'
ART_BUDGET = 2_000_000
# External: Cloudflare Pages refuses any single site file over 25 MiB, https://developers.cloudflare.com/pages/platform/limits/
LAUNCH_VIDEO = 'art/launch-video.mp4'
LAUNCH_POSTER = 'art/launch-poster.webp'
LAUNCH_CAPTIONS = 'art/launch-video.vtt'
LAUNCH = (LAUNCH_VIDEO, LAUNCH_POSTER, LAUNCH_CAPTIONS)
LAUNCH_BUDGET = 24_000_000
LAUNCH_LABEL = 'Watch OpenWiz in two minutes'
LAUNCH_POST = 'https://x.com/openwiz/status/2124709517665657224'
LAUNCH_POST_TEXT = 'See the launch post'
GSAP = 'vendor/gsap-3.15.1.min.js'
NPM_HASHED = {GSAP: 'node_modules/gsap/dist/gsap.min.js'}
VENDOR_HASHES = {
    'vendor/GSAP-LICENSE.txt': '791e7d34e6718aad2bd3e20fa5240a4c0e47d73ee3ca31424652cca52fe9acf0',
    'vendor/LOBE-ICONS-LICENSE.txt': 'add9d7531d1b21646317a8958e38fc727506fa39d24bdecb44154d943c82753a',
    'vendor/LUCIDE-LICENSE.txt': 'b495047bd93a9b06913511076f504daba17d5bbeb3e0650f3bb53a4220329c57',
    'vendor/gsap-3.15.1.min.js': '3d1bea374ab1b703cc5c4105358eec63c4465efdc573931dc116e34a0a190c1b',
}

DRIVER_LOGOS = {
    'drivers/logos/boat-dev.svg': ('9a103b949a566589486527567cda9051c9e2c81aa32e723b332df63067fca533', 'boat.dev'),
    'drivers/logos/cloudroom.png': ('357d4b00935ff9b9ebf676e9dbe35ddd22af82b3e62a0fcafd59341b6b702592', 'Cloudroom'),
    'drivers/logos/monitor.svg': ('9ef659c8515c6afe223a2d60407e7472b086593516f892963569692342ef2189', 'computer'),
    'drivers/logos/amp.svg': ('40c79d8c7baa04c2fee214cc1c66a9797eb6aa96bec6c5b20c7d12cd66490696', 'Amp'),
    'drivers/logos/antigravity.svg': ('d775965ea1f8060538c15f758a3e22487317211fcb6051333b5e023f35aa726f', 'Antigravity'),
    'drivers/logos/augment.svg': ('209fbc88f3118621e8d5996c65c00d0836920fc88ff91e49ec33bf5889b1fbbd', 'Augment'),
    'drivers/logos/capy.svg': ('578d3d133df15597ea8ffad90982f8b6b8acb6307c973b363c46672ae906bfd5', 'Capy'),
    'drivers/logos/cline.svg': ('4aeab2461289ccda34c6f4fe4624127ed37f69e2cab06e8e4bab3a333991bed9', 'Cline'),
    'drivers/logos/conductor.svg': ('f62a1ac6dee70ce4c996cbfa63b9fe2bd426b70cdca6ccbf9ad1a692593b9a8e', 'Conductor'),
    'drivers/logos/crush.png': ('d91bbd007a6c3048a3b3d18203063c71f0489159cf0c3e115e5ee5b98b39fed0', 'Crush'),
    'drivers/logos/cursor.svg': ('878309a7f82021e76cdf211188dd052fe6aaf2f435c24887a731d8a19582d260', 'Cursor'),
    'drivers/logos/devin.svg': ('91aa298be0c31e2c6d889a78728852f345e7abf996349333abacd91f1f769463', 'Devin'),
    'drivers/logos/factory.svg': ('416ea4962d7b0b8be8bec7f7190c13c22d5f20fdcac401aa72886fd5c81d2fb2', 'Factory'),
    'drivers/logos/gemini-cli.svg': ('d2b511e4d9a97bb849526646cf1e7705ffa028a52eb53d847c6c3de1e9a40a73', 'Gemini CLI'),
    'drivers/logos/goose.png': ('9c81dc5407d48372013cf8145d8fc62234ba81749d4d6e454f377d4048a084f2', 'goose'),
    'drivers/logos/hermes.png': ('5fbced606189c9bfc2925a16f8903333041cabbf1f8699fe9fe9b3e24504048f', 'Hermes'),
    'drivers/logos/kilo-code.svg': ('729bf088d9a114d567f133acf36f613cabd83662e4616afcea5ea403e87be8d2', 'Kilo Code'),
    'drivers/logos/kimi-code.svg': ('065fcf81c1920fe9c20edc847392d6b6bb419804975e97076d0e3524fe72930c', 'Kimi Code'),
    'drivers/logos/kiro.svg': ('774cbc1c7ecec8c935a6091595583d7a92fc8289d6f1db3f071c0f50c61c369f', 'Kiro'),
    'drivers/logos/ona.svg': ('84264c2037f0cdec433400e6e0b57f7bfd6609b1e5fa71b11e0fff97ef0a3eca', 'Ona'),
    'drivers/logos/openclaw.svg': ('87d87ee7bb4e6fb868bf5ac1a873fb3669dc5c14cdf71ec8ded97f1869a12ce3', 'OpenClaw'),
    'drivers/logos/opencode.svg': ('6a5e91d7e8f306280a4f4f6acd32e8761fae698e56165602c7f0714ef1a315b3', 'OpenCode'),
    'drivers/logos/openhands.svg': ('c932042b36a7a18c8585dc41e0e03fbff86096ec78718243ccac9fe1c4e110b7', 'OpenHands'),
    'drivers/logos/pane.svg': ('f3b4955a5eb5cc737179620b24de1fe0dd52510eac9b1305d594a9faf71f5a6d', 'Pane'),
    'drivers/logos/pi.svg': ('abd66e7868b2d24f0f0895f9237ee8a6dcb22337583b0dc54aeb595acecb4d6b', 'Pi'),
    'drivers/logos/qwen-code.svg': ('24156c849c9124505e13b38c6583a9d5d85a1f57d996c324d967f480a4d88696', 'Qwen Code'),
    'drivers/logos/sculptor.svg': ('2eb7928468190733a86a029629a87b5a042278343267c09df4bbcc35e47787ca', 'Sculptor'),
    'drivers/logos/tembo.svg': ('3d104abb6157e8cf59d2b6d047d74aac76dddc4b461657bb2472b80c8cd9b016', 'Tembo'),
    'drivers/logos/warp.svg': ('66dca2f684bb2250d5294e7f60b190afb7690c79a03bd6e6d4507f0da6a0d7aa', 'Warp'),
}

FONT_FILES = ('fonts/Geist-var.woff2', 'fonts/GeistMono-var.woff2')
PAGE_STYLES = {'changelog/index.html': 'changelog/changelog.css', 'market/index.html': 'market/market.css', 'book/index.html': 'book/book.css'}
LOADER_STYLE, LOADER_SCRIPT = 'wiz-loader/wiz-loader.css', 'wiz-loader/wiz-loader.js'
LOADER_PAGES = ('index.html', 'faq/index.html')
LOADER_BUDGET = 10_240
DOCS_STYLE = 'docs-site/docs.css'
HASHED = FONT_FILES + ('tokens.css', 'site.css', *PAGE_STYLES.values(), DOCS_STYLE, 'book/book.js', 'market/market.js', 'market/copy.js', LOADER_STYLE, LOADER_SCRIPT, GSAP, 'site.js', 'faq.js')
APP_PAGE = 'app/index.html'
APP_STYLE = 'app/ember.css'
APP_FOUND = {(folder, ext): tuple(sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / folder).glob(f'*.{ext}')))
             for folder in ('app/pages', 'app/cards') for ext in ('js', 'css')}
APP_PARTS = APP_FOUND['app/pages', 'js'] + APP_FOUND['app/cards', 'js']
APP_PART_STYLES = APP_FOUND['app/pages', 'css'] + APP_FOUND['app/cards', 'css']
APP_LEGACY_ORDER = ('app/pages/you.js', 'app/pages/specs.js', 'app/pages/spec.js', 'app/pages/agents.js')
APP_NEEDED = set(APP_FOUND['app/pages', 'js'] + APP_FOUND['app/pages', 'css'])
APP_SCRIPTS = ('app/data.js', 'app/records.js', 'app/ui.js') + APP_PARTS + ('app/palette.js', 'app/shell.js')
APP_VENDOR = {'app/vendor/dagre-3.1.3.min.js': ('node_modules/@dagrejs/dagre/dist/dagre.min.js', 'app/pages/spec.js'),
              'app/vendor/dagre-LICENSE.txt': ('node_modules/@dagrejs/dagre/LICENSE', None)}
HASHED += (APP_STYLE,) + APP_PART_STYLES + APP_SCRIPTS
SHOWCASE_PAGE = 'showcase/index.html'
HASHED += ('showcase/showcase.css', 'showcase/showcase.js')
SITE_CSP = ("default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; "
            "img-src 'self' data:; media-src 'self'; font-src 'self'; "
            "connect-src 'self' https://api.github.com https://cloudflareinsights.com; frame-src 'none'; object-src 'none'; "
            "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests")
SITE_HEADERS = (
    'Strict-Transport-Security: max-age=31536000',
    f'Content-Security-Policy: {SITE_CSP}',
    'X-Frame-Options: DENY',
    'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    'Cross-Origin-Opener-Policy: same-origin',
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: strict-origin-when-cross-origin',
)
TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com'
ASK_CSP = re.sub(r"(script-src [^;]*);", rf"\1 {TURNSTILE_ORIGIN};", SITE_CSP, count=1).replace("frame-src 'none';", f"frame-src {TURNSTILE_ORIGIN};")
assert ASK_CSP.count(TURNSTILE_ORIGIN) == 2, 'the Ask a Wiz CSP must add Turnstile to script-src and frame-src'
ASK_PATHS = ('/', '/faq/*')
APP_CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; "
           "connect-src 'self' https://api.github.com; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
CACHE_HTML = 'public, max-age=0, must-revalidate'
CACHE_IMMUTABLE = 'public, max-age=31536000, immutable'
CACHE_MEDIA = 'public, max-age=604800, stale-while-revalidate=2592000'
SECURITY_TXT = '.well-known/security.txt'
SECURITY_TXT_MIN_DAYS = 60
RFC3339 = re.compile(r'^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$')
ROBOTS_TXT = 'robots.txt'


def parse_headers(text):
    rules = []
    current = None
    for raw in text.splitlines():
        if not raw.strip() or raw.lstrip().startswith('#'):
            continue
        if raw.startswith('/'):
            pattern = raw.strip()
            assert pattern.count('*') <= 1, f'_headers rule may contain at most one * splat: {pattern}'
            parts = []
            i = 0
            while i < len(pattern):
                if pattern[i] == '*':
                    parts.append('.*')
                    i += 1
                elif pattern[i] == ':':
                    m = re.match(r':[A-Za-z0-9_]+', pattern[i:])
                    assert m, f'invalid :placeholder in _headers rule: {pattern}'
                    parts.append('[^/]+')
                    i += len(m[0])
                else:
                    parts.append(re.escape(pattern[i]))
                    i += 1
            current = (pattern, re.compile('^' + ''.join(parts) + '$'), [])
            rules.append(current)
        else:
            assert current is not None, f'header line without a path rule: {raw}'
            line = raw.strip()
            if line.startswith('!'):
                current[2].append(('!', line[1:].strip().lower(), None))
            else:
                name, sep, value = line.partition(':')
                assert sep, f'malformed header line: {raw}'
                current[2].append(('+', name.strip().lower(), value.strip()))
    return rules


def match_headers(rules, path):
    values = {}
    for _, regex, entries in rules:
        if regex.match(path):
            for op, name, value in entries:
                if op == '!':
                    values.pop(name, None)
                else:
                    values.setdefault(name, []).append(value)
    return values


def expected_cache_control(rel):
    if rel.endswith(('.css', '.js')):
        return CACHE_IMMUTABLE
    if rel.startswith('fonts/') and rel.endswith('.woff2'):
        return CACHE_IMMUTABLE
    if (rel.startswith(('art/', 'brand/', 'drivers/logos/'))
            or rel in ('favicon.ico', 'favicon.svg', 'apple-touch-icon.png')
            or (rel.startswith('app/') and rel.endswith(('.svg', '.png', '.ico')))
            or rel.endswith(('.mp4', '.vtt'))):
        return CACHE_MEDIA
    return CACHE_HTML


def fingerprint(name, data):
    return re.sub(r'\.(css|js|woff2)$', rf'.{sha256(data).hexdigest()[:10]}.\1', name)


def built_asset_bytes(name, font_names=None):
    data = (ROOT / NPM_HASHED.get(name, name)).read_bytes()
    if name in ('site.js', 'app/cards/spec.js'):
        data += (ROOT / 'video-playback.js').read_bytes()
    if name.endswith('.css') and font_names:
        text = data.decode('utf-8')
        for font, hashed in font_names.items():
            text = text.replace(f"'/{font}'", f"'/{hashed}'").replace(f'"/{font}"', f'"/{hashed}"')
        return text.encode('utf-8')
    return data


def fill_checkout(html):
    if 'data-slot="checkout-' not in html:
        return html
    return subprocess.run(
        ['node', '--input-type=module', '-e',
         "import { readFileSync } from 'node:fs'; import { withCheckout } from './scripts/pricing.mjs';"
         "process.stdout.write(withCheckout(readFileSync(0, 'utf8')));"],
        cwd=ROOT, input=html, text=True, stdout=subprocess.PIPE, check=True).stdout


def fingerprinted_page(html, cta=False):
    for name, hashed in FINGERPRINTS.items():
        html = html.replace(f'"/{name}"', f'"/{hashed}"')
    html = html.replace('<template data-slot="top-bar"></template>', top_bar((ROOT / 'index.html').read_text()))
    if '<template data-slot="install-instructions"></template>' in html:
        live = install_switch(landing_source((ROOT / 'index.html').read_text())) == 'live'
        copy = ('Paste this line into your coding agent.' if live else
                'Public installation is coming soon. This is the line to paste into your coding agent when it is available.')
        html = html.replace('<template data-slot="install-instructions"></template>', f'<p>{copy}</p>')
    html = fill_checkout(html)
    return with_faq(with_footer(with_cta(html))) if cta else html


CTA = (ROOT / 'header-cta.html').read_text()
CTA_LINK = '<a class="nav-team" href="/team/">'
TOP_BAR_END = '  </nav>\n</header>'
TEAM_PAGE = 'team/index.html'
BOOK_PLACEHOLDER = '#book'
TEAM_KICKER = 'For teams who use Claude Code or Codex'
TEAM_HEADLINE = 'Leave the call with a reviewed pull request.'
TEAM_LEAD = ('Jake, who built OpenWiz, sets up an agent factory with your team on your own repository. '
             'Pick one small, real change: your agents build and review it. Merging stays your call.')
TEAM_NEEDS = '30 minutes. Bring a repository with working CI and a signed-in Claude Code or Codex.'
TEAM_STEPS = (('Connect', 'We connect OpenWiz to your repository and the coding agents you already use.'),
              ('Decide', 'You pick one small, real change and answer a few questions about it.'),
              ('Ship', 'Your agents build it, a second agent reviews it, and the pull request opens on your repository. '
                       'Merging is your call.'))
TEAM_PARTS = ('On the call', 'What you’re setting up', 'One small change. One call.')
TEAM_FACTS = ('OpenWiz 0.1.3 is out: open source, Apache-2.0.',
              'It never touches a login and runs no server of ours.',
              'Which drivers passed their live check: the Drivers page.',
              'One person built it, with fleets of agents.')
TEAM_DESCRIPTION = 'Book a 30-minute call to set up OpenWiz with your team and run a fleet on your own repository.'
TEAM_NEVER = re.compile(r'\binstall|\bguarantee|\bpric(?:e|es|ing)\b|\bcost|\bfree\b|\bcheckout|[$€£]\s*\d|\bper (?:month|seat|user)\b'
                        r'|\bcustomers?\b|\btrusted\b|\btestimonial|\bresults?\b|\bcloudroom\b|\bships on\b|\bminute \d'
                        r'|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:drivers|hosts)\b|\b\d+ of \d+\b', re.I)
REPORT_LINK = 'https://github.com/openwizdev/openwiz/issues/new?template=feedback.yml'
FOOTER = (ROOT / 'footer.html').read_text()
FOOTER_SLOT = '<template data-slot="footer"></template>\n'
FOOTER_LINKS = (('/what-is-openwiz/', 'What is OpenWiz?'), ('/guides/run-many-coding-agents/', 'Guide'), ('/drivers/', 'Drivers'), ('/market/', 'Market'), ('/changelog/', 'Changelog'), ('/pricing/', 'Pricing'), ('/docs/', 'Docs'),
                ('/faq/', 'FAQ'), ('/app/', 'The app'), (REPORT_LINK, 'Report a problem'), ('/team/', 'For teams'),
                ('https://github.com/openwizdev/openwiz', 'GitHub'), ('https://x.com/openwiz', 'X @openwiz'))
FOOTER_LINE = 'Apache-2.0. Owned by no one.'
COUNT_NOTICE = ('openwiz.dev counts visits with Cloudflare Web Analytics and selected clicks with Cloudflare Analytics Engine, '
                'without cookies or personal data.')
X_ACCOUNT = 'https://x.com/openwiz'
CLOUDROOM_LINK = 'https://cloudroom.dev'
INSTALL_GUIDE = 'https://github.com/openwizdev/OpenWiz/blob/v0.1.3/docs/install.md'
INSTALL_GUIDE_ARM = INSTALL_GUIDE + '#what-happens-in-order'
INSTALL_ARM = 'On ARM64 Linux, install from the install guide for now, because the install skill your agent follows still turns ARM Linux away.'
INSTALL_ARM_HTML = INSTALL_ARM.replace('the install guide', f'<a href="{INSTALL_GUIDE_ARM}" rel="noreferrer">the install guide</a>')
INSTALL_LINKS = (
    'https://claude.com/product/claude-code',
    'https://openai.com/codex/',
)
BOOK_PAGE = 'book/index.html'
BOOK_CAL_LINK = 'https://cal.com/openwiz-jake/setup'
INSTALL_PLATFORMS = 'For macOS on Apple silicon or Intel, or Linux on x86_64 or ARM64 (aarch64) with glibc 2.34 or later.'
INSTALL_NOTE = ("No CloudRoom needed: in OpenWiz 0.1.3 you install it and run your first fleet on your own computer, with the Claude Code "
                "or Codex you're already signed in to. CloudRoom is installed and signed in to only if you pick it. "
                + INSTALL_PLATFORMS + ' ' + INSTALL_ARM)
INSTALL_PREREQS = 'You need Python 3.9 or later, git, and the GitHub CLI (gh). See the install guide.'
INSTALL_PREREQS_HTML = f'<p>You need Python 3.9 or later, git, and the GitHub CLI (gh). See <a href="{INSTALL_GUIDE}" rel="noreferrer">the install guide</a>.</p>'
INSTALL_NOTE_HTML = ('<details class="install-note"><summary>Details for developers</summary><p>No CloudRoom needed: in OpenWiz 0.1.3 you install it and run your first fleet '
                     "on your own computer, with the Claude Code or Codex you're already signed in to. "
                     '<a href="https://cloudroom.dev" rel="noreferrer">CloudRoom</a> is installed and signed in to only if you pick it. '
                     + INSTALL_PLATFORMS + ' ' + INSTALL_ARM_HTML + '</p>'
                     + INSTALL_PREREQS_HTML + '</details>')
FAQ = (ROOT / 'faq.html').read_text()
FAQ_TOP = re.sub(r'<(/?)h3\b', r'<\1h2', re.sub(r'<(/?)h2\b', r'<\1h1', FAQ))
FAQ_SLOTS = {'<template data-slot="faq"></template>\n': FAQ, '<template data-slot="faq-h1"></template>\n': FAQ_TOP}
FAQ_PAGE = 'faq/index.html'
FAQ_ON = {'index.html': FAQ, FAQ_PAGE: FAQ_TOP}
FAQ_ROWS = re.compile(r'<div class="faq-row">\s*<h3 class="faq-q"><button ([^>]*)>([\s\S]*?)</button></h3>\s*<div class="faq-a" id="([^"]*)"><div>([\s\S]*?)</div></div>\s*</div>')
FAQ_TITLE = ('Questions', 'The short ones are here.')
FAQ_QUESTIONS = ('What is OpenWiz?', 'What is a kernel?', 'What do I need to run it?', 'What do I need before installing?',
                 'Where do my agents run?', 'Does OpenWiz see my code or my logins?', 'What does it cost?',
                 'Is this the OpenWiz for the GP2X Wiz?',
                 'Can you set it up for my team?', 'How does openwiz.dev count visits and clicks?')
DISAMBIGUATION = ('This OpenWiz is the open source agent factory for coding agents. It is not the open firmware for the GP2X Wiz handheld '
                  'or the Windows utility of the same name.')
FAQ_PREREQS = ('macOS on Apple silicon or Intel, or Linux on x86_64 or ARM64 (aarch64) with glibc 2.34 or later, with Python 3.9 or later, '
               'git, and the GitHub CLI (gh). ' + INSTALL_ARM + ' See the install guide for every step and command.')
FAQ_TEAM = 'Yes. Book a 30-minute call. Your first fleet ships on it.'
SUPPORTER_COST = ('Apprentice ($0.99), Wizard ($9.99) and Archmage ($99.99) are monthly supporter tiers. '
                  'Each tier supports the project and includes the same software as Free.')
FAQ_COST = ('OpenWiz is free and open source (Apache-2.0). ' + SUPPORTER_COST +
            ' See Pricing. You still pay only for the models and machines you already use.')
LOCAL_WAKE = ('a scheduled job that wakes your fleet every 10 minutes is offered, and installed on your yes, only if that '
              'session ends before the work is done')
FAQ_WHERE = ("Builders run where you choose: this computer, with the Claude Code or Codex you're signed in to, boat.dev, "
             "or CloudRoom. Each is a driver that passed the same five-check test. Since OpenWiz 0.1.1, your first fleet's builders "
             'and reviewers on this computer start with your own login. In OpenWiz 0.1.3, that first fleet runs in your current '
             'session, and ' + LOCAL_WAKE + '. In OpenWiz 0.1.0, you started builders by hand on this computer or boat.dev, '
             'and the automatic fleet ran in CloudRoom.')


def with_footer(html):
    assert html.count(FOOTER_SLOT) == 1, 'a site page needs exactly one footer slot'
    return html.replace(FOOTER_SLOT, FOOTER)


def with_faq(html):
    for slot, faq in FAQ_SLOTS.items():
        html = html.replace(slot, faq)
    return html


def with_cta(html):
    assert html.count(TOP_BAR_END) == 1, 'a site page needs exactly one top bar'
    return html.replace(TOP_BAR_END, CTA + TOP_BAR_END)


FONT_FINGERPRINTS = {name: fingerprint(name, (ROOT / name).read_bytes()) for name in FONT_FILES}
FINGERPRINTS = {name: fingerprint(name, built_asset_bytes(name, FONT_FINGERPRINTS)) for name in HASHED}
ASK_INDEX = 'ask-index.json'
CHANGELOG_FEED = 'changelog/feed.xml'
ATOM_NS = {'a': 'http://www.w3.org/2005/Atom'}
ATOM_TYPE = 'application/atom+xml'
DISCOVERY_FILES = {ROBOTS_TXT, 'sitemap.xml', 'llms.txt', 'llms-full.txt', CHANGELOG_FEED}
ABOUT_PAGE = 'what-is-openwiz/index.html'
GUIDE_PAGE = 'guides/run-many-coding-agents/index.html'
GUIDE_H1 = 'How to run many coding agents at once'
GUIDE_STEPS = re.compile(r'<li><strong>([^<]+)\.</strong>([\s\S]*?)</li>')
GUIDE_NEVER = re.compile(r'\b0\.1\.(?:[4-9]|\d\d)|\b0\.0[3-9]\b')
NOT_FOUND = '404.html'
COUNTERS_PAGE = 'counters/index.html'
COUNTERS_SLOT = '<template data-slot="counters"></template>'
COUNTERS = ('<!-- counters:start -->', '<!-- counters:end -->')
ABOUT_LINK = '<p class="wrap about-link"><a href="/what-is-openwiz/">What is OpenWiz?</a></p>\n'
STATIC = {
    'market/registry.json', 'market/featured.json',
    'index.html', 'changelog/index.html', 'drivers/index.html', 'team/index.html', 'faq/index.html', 'market/index.html', 'pricing/index.html', '_headers', SECURITY_TXT, APP_PAGE, 'app/manifest.webmanifest',
    'SKILL.md', 'fonts/OFL.txt',
    'c76a1a01e62d088edd3789d30d6a4d29.txt',
    'deploy-commit.txt',
} | ART | set(ICON_HASHES) | set(VECTORS) | (set(VENDOR_HASHES) - {GSAP}) | set(APP_VENDOR) | set(DRIVER_LOGOS) | {ASK_INDEX, ABOUT_PAGE, GUIDE_PAGE, NOT_FOUND, COUNTERS_PAGE} | DISCOVERY_FILES
DEPLOY_COMMIT = 'deploy-commit.txt'
RUNTIME = STATIC | {SHOWCASE_PAGE} | set(FINGERPRINTS.values())


def built_fingerprints(root):
    names = {}
    for name in HASHED:
        stem, ext = name.rsplit('.', 1)
        found = [p.relative_to(root).as_posix() for p in root.glob(f'{stem}.*.{ext}')
                 if re.fullmatch(rf'{re.escape(stem)}\.[0-9a-f]{{10}}\.{ext}', p.relative_to(root).as_posix())]
        assert len(found) == 1, f'expected one fingerprinted {name}, found {found}'
        assert fingerprint(name, (root / found[0]).read_bytes()) == found[0], f'fingerprint does not match content: {found[0]}'
        names[name] = found[0]
    return names
BANNED_COPY = ('play' 'book',)
LISTING_PAGE = re.compile(r'dist/market/[^/]+/index\.html')
LISTING_MIRRORS = ('dist/market/index.html', 'dist/market.md', 'dist/llms-full.txt', 'dist/ask-index.json')
LISTING_RUN = re.compile(r'[^\s-]+')
LISTING_SPACE = re.compile('[\t\n\v\f\r \xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+')
LISTING_TAG = re.compile(r'[a-z0-9-]+')
LISTING_SOURCE = re.compile(r'([^@]+@[0-9a-f]{12})[0-9a-f]{28}')
LISTING_URL = re.compile(r'(https://[^/?#]+)(.*)')


def listing_html(text):
    return re.sub(r'[&<>"\']', lambda m: {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[m[0]], text)


def listing_wrapped(text):
    out, last = '', 0
    for match in LISTING_RUN.finditer(text):
        if len(match[0].encode('utf-16-le')) // 2 < 15:
            continue
        chunks = [match[0][i:i + 12] for i in range(0, len(match[0]), 12)]
        out += listing_html(text[last:match.start()]) + '<wbr>'.join(map(listing_html, chunks))
        last = match.end()
    return out + listing_html(text[last:])


def listing_markdown(text):
    return re.sub(r'[\\`*_\[\]<>]', lambda m: '\\' + m[0], text)


def listing_renders(string):
    squashed = LISTING_SPACE.sub(' ', string).strip(' ')
    renders = {string, squashed}
    if LISTING_TAG.fullmatch(string):
        kind_word = string[:1].upper() + string[1:]
        category_label = string.replace('-', ' ')[:1].upper() + string.replace('-', ' ')[1:]
        renders |= {kind_word, category_label}
    skill_source = LISTING_SOURCE.fullmatch(string)
    if skill_source:
        renders.add(skill_source[1])
    link = LISTING_URL.fullmatch(string)
    if link:
        mirror_target = link[1].lower() + link[2].replace('(', '%28').replace(')', '%29')
        renders.add(mirror_target)
    return {render for render in renders if any(word in render.lower() for word in BANNED_COPY)}


def blank_strings(value):
    if isinstance(value, str):
        return ''
    if isinstance(value, list):
        return [blank_strings(item) for item in value]
    if isinstance(value, dict):
        return {key: blank_strings(item) for key, item in value.items()}
    return value


def banned_listing_text(registry):
    return tuple(string for string in font_chars.listing_text(registry) if any(word in string.lower() for word in BANNED_COPY))


def rendered_listing_text(registry):
    renders = {render for string in banned_listing_text(registry) for render in listing_renders(string)}
    return tuple(sorted(renders, key=lambda render: (-len(render), render)))


def rendered_copy_banned(reader, listing_copy=()):
    readings = [reader.joined(), reader.spaced()] + reader.attrs
    return any(word in re.sub(r'\s+', ' ', font_chars.without_listing_text(reading, listing_copy)).lower()
               for reading in readings for word in BANNED_COPY)


@lru_cache(maxsize=8)
def listing_forms(registry, mtime_ns, size, ctime_ns, inode):
    forms = {form for render in rendered_listing_text(registry)
             for form in (render, listing_html(render), listing_wrapped(render), listing_markdown(render),
                          json.dumps(render)[1:-1], json.dumps(render, ensure_ascii=False)[1:-1])}
    return tuple(sorted(forms, key=lambda form: (-len(form), form)))


def without_listing_copy(path, text, registry):
    if path == 'dist/market/registry.json' and text.partition('\n')[2].encode() == registry.read_bytes():
        path = font_chars.MARKET_REGISTRY
    if path == font_chars.MARKET_REGISTRY:
        try:
            data = json.loads(text.partition('\n')[2])
            listings = data['listings']
        except (ValueError, KeyError, TypeError):
            return text
        if not isinstance(listings, list):
            return text
        data['listings'] = blank_strings(listings)
        return path + '\n' + json.dumps(data, ensure_ascii=False)
    if (path in LISTING_MIRRORS or LISTING_PAGE.fullmatch(path)) and any(word in text.lower() for word in BANNED_COPY):
        registry = Path(registry)
        try:
            stat = registry.stat()
        except OSError:
            return text
        forms = listing_forms(str(registry), stat.st_mtime_ns, stat.st_size, stat.st_ctime_ns, stat.st_ino)
        return font_chars.without_listing_text(text, forms)
    return text


# PRIVACY: generic private-context markers only; never copy personal literal lists here.
DENYLIST = ('closedwiz', '/users/', '/home/', 'private/evidence/',
            'docs/grills/', 'thr_', 'cr_sub_')
ASK_DOC_HOME = '/' + 'home/' + 'someone/'
FONT_HASHES = {
    'fonts/Geist-var.woff2': '048e449054f7b224ba304b13c430f8e381f5eeda7777ba4d88a5e7dafa3f4b26',
    'fonts/GeistMono-var.woff2': '9e8aaba5adee50826485cff3187dc86d45f7dd4799a80371af0f369bbd999989',
    'fonts/OFL.txt': 'c683bfbcc7e087f5d37a54ef628f10387c451a83ddc459b151403a164ac46c90',
}
PRICING_PAGE = 'pricing/index.html'
PRICING_LEAD = ('OpenWiz stays free and open source. Each supporter tier helps fund the project. '
                'The software is the same on every tier, including Free.')
PRICING_FREE = ('The whole product, open source under Apache-2.0.', 'Install it, run fleets, and use the app.',
                'You pay your own model and machine bills.')
PRICING_SAME = 'The same OpenWiz as Free.'
PRICING_SUPPORTER = (
    ('Priority support: your issues get a supporter label and a first answer within 72 hours.', PRICING_SAME),
    ('Faster priority support (a first answer within 24 hours), and a vote on what goes into the next version.',
     PRICING_SAME),
    ('Everything in Wizard, plus a direct private line to Jake, and a monthly call.', PRICING_SAME),
)
PRICING_CADENCE = re.compile(r'class="price-cadence"|friday|thursday', re.I)
PRICING_NOTE = 'Claude, Codex, CloudRoom and boat.dev bill you themselves.'
ABOUT_COST = ('OpenWiz is free and released under the Apache License 2.0. ' + SUPPORTER_COST +
              ' See Pricing. You pay for the models and machines you use.')
GUIDE_COST = ('OpenWiz is free and released under the Apache License 2.0. ' + SUPPORTER_COST +
              ' See Pricing. You pay only for the models and machines you use: your Claude Code or Codex plan, '
              'and any host you pick. boat.dev bills per second while a sandbox runs, and CloudRoom’s charges are its own, on your plan with it.')
ENTITY_NAME = 'OpenWiz, the open source agent factory'


def title_of(page):
    return page.head_fields['title'][0]


@cache
def discovery_registry():
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
        import { pageFile, siteRegistry } from './scripts/registry.mjs';
        console.log(JSON.stringify(Object.fromEntries(
            Array.from(siteRegistry().values(), entry => [pageFile(entry.path), entry])
        )));
    """], cwd=ROOT, text=True))


ANSWER_PAGES = tuple(name for name, entry in discovery_registry().items() if entry['section'] == 'answers')
RELATED_QUESTIONS = re.compile(r'<!-- related-questions:start -->[\s\S]*?<!-- related-questions:end -->')
RELATED_SLOT = '<template data-slot="related-questions"></template>'
PAGES = ('index.html', 'changelog/index.html', 'drivers/index.html', TEAM_PAGE, 'book/index.html', FAQ_PAGE, 'market/index.html', ABOUT_PAGE, GUIDE_PAGE, PRICING_PAGE)
SITE_PAGES = PAGES + (NOT_FOUND, COUNTERS_PAGE) + ANSWER_PAGES
ALL_PAGES = SITE_PAGES + (APP_PAGE,)
STORY_COPY = ('Build a to-do app', 'Bring any agent', 'Sign in with GitHub', 'Put the app on your phone')
OLD_EXAMPLE = ('dark mode', 'dark-mode')
MOTION_OK = '@media (prefers-reduced-motion:no-preference)'
PHONE_QUERY = re.compile(r'\(max-width:[0-9]+px\)')
CHANGELOG_MAIN = '53ec7d0b87a84daf1ad319c06ed75ea810e35bd269496612631b7d4f5750d1dc'
CHANGELOG_LINKS = ('/changelog/', '/changelog')
PUBLIC_REPOS = ('OpenWiz', 'WizSkills', 'WizLoops', 'WizPlugins', 'WizSite')
PUBLIC_WIZ_NAMES = set(PUBLIC_REPOS) | {'WizBar'}
RELEASES = ('<!-- releases:start -->', '<!-- releases:end -->')
RELEASE_DIR = ROOT / 'changelog/releases'
RELEASE_FIELDS = ('name', 'semver', 'date', 'headline', 'bullets', 'notes')
RELEASE_BULLETS = (1, 6)
RELEASE_BULLET_MAX = 120
RELEASE_HEADLINE_MAX = 80
RELEASE_AREAS = (2, 12)
RELEASE_AREA_NAME_MAX = 40
RELEASE_LINES_MAX = 80
RELEASE_LINE_MAX = 300
RELEASE_SWITCH = ROOT / 'release.json'
PRE_RELEASES = 'https://github.com/openwizdev/OpenWiz/releases'
MONTHS = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')
DRIVERS_PAGE = 'drivers/index.html'
MARKET_PAGE = 'market/index.html'
MARKET = ('<!-- market:start -->', '<!-- market:end -->')
MARKET_SLOT = '<template data-slot="market"></template>'
MARKET_REPO = 'https://github.com/openwizdev/WizMarket'
DRIVERS_LINKS = ('/drivers/', '/drivers')
DRIVERS_DATA = 'drivers/drivers.json'
DRIVER_RELEASE = ('0.1.3', 'v0.1.3')
DRIVER_KINDS = {'host': ('Hosts', 'Where your agents run. Each host has its own driver.'),
                'harness': ('Harnesses', 'Which agent you already use. Each runs on the local driver, on your computer or a VPS.')}
DRIVER_LADDER = {
    'shipped': ('Shipped in 0.1.3', 'In the release. Its driver passed the five-check test on its real host.'),
    'live': ('Live-checked', 'Passed the five-check test on its real host. Merged, not in a release yet.'),
    'merged': ('Merged', 'On OpenWiz main, waiting on its live check. Not in a release yet.'),
    'review': ('In review', 'An open pull request.'),
    'planned': ('Planned', 'A ticket, not built yet.'),
    'held': ('Held', 'Stopped until the reason on its row is solved.'),
    'parked': ('Parked', 'Set aside: the host lacks something every driver needs.'),
}
DRIVER_FILTERS = (('shipped',), ('live',), ('merged',), ('review',), ('planned',), ('held', 'parked'))
DRIVER_ENTRY_KEYS = {'id', 'name', 'kind', 'state', 'logo', 'mark', 'login', 'note', 'reason', 'kit', 'evidence', 'docs'}
DRIVER_SHIPPED = {
    'boat-dev': ('host', 'boat.dev', 'In 0.1.1 you start builders by hand here.', 'boat'),
    'vps': ('host', 'Your own computer or VPS', "In 0.1.1 your first fleet runs here with the Claude Code or Codex you're signed in to, no Cloudroom needed.", 'local'),
    'cloudroom': ('host', 'Cloudroom', 'In 0.1.1 the automatic fleet runs here if you pick it; Cloudroom is optional.', 'cloudroom'),
    'claude-code': ('harness', 'Claude Code', 'Built into the local driver, on your computer or a VPS.', 'local'),
    'codex': ('harness', 'Codex', 'Built into the local driver, on your computer or a VPS.', 'local'),
}
DRIVER_LIVE = {'openclaw': ('host', 'OpenClaw', '2026-11-22', 'https://github.com/openwizdev/OpenWiz/issues/1991#issuecomment-7087326408')}
DRIVER_DATE = 'On a real account, 2026-11-19'
DRIVER_PASSED = {
    'boat-dev': ('2026-11-19', 'https://github.com/openwizdev/OpenWiz/pull/1444'),
    'cloudroom': ('2026-11-20', 'https://github.com/openwizdev/OpenWiz/pull/1458#issuecomment-7034556153'),
    'vps': ('2026-11-20', 'https://github.com/openwizdev/OpenWiz/pull/1455#issuecomment-7034588211'),
}
DRIVER_LOGINS = {
    'boat-dev': 'Login: held by boat.dev',
    'vps': 'Login: stays on your machine',
    'cloudroom': 'Login: held by Cloudroom',
    'claude-code': 'Login: stays on your machine',
    'codex': 'Login: stays on your machine',
}
DRIVER_HARNESS_LOGIN = 'stays on your machine'
DRIVER_ALSO = 'Cloudroom and your own computer or VPS passed the same five checks on 2026-11-20.'
DRIVER_STALE = re.compile(r'being fixed|works today|kit run next|in progress|not (?:yet )?run(?: yet)?|kit run (?:comes )?next', re.I)
KIT_CHECKS = ('version', 'start', 'wake', 'stop', 'token')
HOST_PILLS = (
    ('vps', 'Your computer or VPS', 'passed 5 of 5', 'passed'),
    ('cloudroom', 'Cloudroom', 'passed 5 of 5', 'passed'),
    ('boat-dev', 'boat.dev', 'passed 5 of 5', 'passed'),
)
DRIVER_NUMBERS = {'0', '02', '1', '5'}
DRIVER_JARGON = re.compile(r'\b\d+\s+(?:drivers?|words?|checks?|commands?|passed)\b|\b(?!5 of 5\b)\d+\s+of\s+\d+\b', re.I)
DRIVER_RESULT = re.compile(r'\ball five checks\b|\bfive passed checks\b|\bfive of five\b', re.I)
DRIVER_RESULT_MAX = 2
DRIVER_EXPLAINER_WORDS = ('driver', 'agents', 'tickets', 'four commands, plus its schema', 'five-check test')
DRIVER_COMMANDS = 'answers four commands, plus its schema.'
PROOF_LINES = (
    ('version', 'It names the kernel\'s records version, and prints its schema unchanged.'),
    ('start', 'It answered a run id, and the agent\'s status note appeared on a throwaway ticket.'),
    ('wake', 'It reached the same run again: that note was edited, never a second one.'),
    ('stop', 'It ended the run: a wake after it was refused, and nothing the run started still runs.'),
    ('token', 'No credential appeared in its output, command lines or environment, and it refused a token field.'),
)
TOKEN_CLAIM = 'no credential appeared in its output, command lines or environment, and it refused a token field'
TOKEN_BROAD = re.compile(r'credentials? leaks?|leaks? no credential|never leaks?|proves? no credential|no credential (?:can|will|ever)', re.I)
DRIVER_LOGO_MAX = 30_000
DRIVER_MIN_FONT = 12
DRIVER_LABEL_TRACKING = 0.06
OWN_DRIVER = 'Write your own driver'
OWN_DRIVER_LOCAL = ('/market/',)
OPENWIZ_REPO = 'https://github.com/openwizdev/OpenWiz'
DRIVER_DESCRIPTION = 'OpenWiz drivers use four commands and one test kit. See results for the shipped drivers: boat.dev, CloudRoom and your own computer or VPS.'
DRIVER_ART_BUDGET = 400_000
DRIVER_EVIDENCE = re.compile(r'https://github\.com/openwizdev/OpenWiz/(pull|issues)/[1-9]\d*(?:#issuecomment-[1-9]\d*)?')
DRIVER_LOGO_OF = {
    'boat-dev': 'boat-dev.svg', 'vps': 'monitor.svg', 'cloudroom': 'cloudroom.png', 'openclaw': 'openclaw.svg',
    'hermes': 'hermes.png', 'factory': 'factory.svg', 'devin': 'devin.svg', 'conductor': 'conductor.svg', 'cursor': 'cursor.svg',
    'pane': 'pane.svg', 'openhands': 'openhands.svg', 'warp-oz': 'warp.svg', 'tembo': 'tembo.svg', 'capy': 'capy.svg', 'ona': 'ona.svg',
    'amp': 'amp.svg', 'antigravity': 'antigravity.svg', 'warp-local': 'warp.svg', 'auggie': 'augment.svg', 'gemini': 'gemini-cli.svg',
    'goose': 'goose.png', 'kimi': 'kimi-code.svg', 'pi': 'pi.svg', 'qwen': 'qwen-code.svg', 'kilo': 'kilo-code.svg',
    'cursor-cli': 'cursor.svg', 'kiro': 'kiro.svg', 'crush': 'crush.png', 'opencode': 'opencode.svg', 'sculptor': 'sculptor.svg',
    'cline': 'cline.svg',
}
DRIVER_NO_MARK = {'codespaces', 'sprites', 'opencomputer', 'grok-bot', 'junie', 'copilot', 'vibe'}
DRIVER_INLINE_MARKS = {'claude-code': 'bc1015824536e73f5b3e928d351221d563286280016ce869f3611e10a3c03eff', 'codex': 'a7752631d26b26095c4671f55cd7556ce89445c5ed6d2dd473ac248f227d62a4'}
DRIVER_LOCKUPS = {'boat-dev.svg'}
DRIVER_REASONS = {
    'opencomputer': 'Its key header is unsupported',
    'cline': 'No headless wake by session',
    'grok-bot': 'The host has no programmatic wake or stop',
}
DRIVER_HIDDEN = re.compile(r'\s(?:style|hidden|aria-hidden|inert)\b|\bclass="[^"]*\b(?:hidden|sr-only|visually-hidden)\b', re.I)
DRIVER_LEAD = 'A host is where your agents run. A harness is the agent you already use. Each row says its state and links its proof.'
DRIVER_START_NOTE = ("In OpenWiz 0.1.3, your first fleet runs on your own computer with the Claude Code or Codex you're signed in to, "
                     'no Cloudroom needed. Cloudroom is optional; on boat.dev, a scheduled job installed on your yes starts or wakes '
                     'the orchestrator, which starts builders.')
DRIVER_LOGO_NOTE = ('Logos belong to their owners. They name the products these drivers and harnesses are for, '
                    'not a partnership, and not what runs today: each row says its state.')
DRIVER_UNSHIPPED_CLAIM = re.compile(r'\b(?:supported|supports?|released|passed|passes|available|ready|works|ships?|shipped|soon|today|live)\b', re.I)


def srcset_urls(value):
    return [part.split()[0] for part in (value or '').split(',') if part.strip()]


def screen_media(value):
    return any(not re.match(r'^(?:(?:only\s+)?print\b|not\s+all$)', query.strip().lower())
               for query in (value or 'all').split(','))


def blocks_rendering(attrs, in_head):
    kind = (attrs.get('type') or '').strip().lower().split(';', 1)[0].strip()
    classic = kind in ('', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript',
                       'text/jscript', 'text/livescript', 'text/x-javascript', 'text/x-ecmascript',
                       'application/x-javascript', 'application/x-ecmascript') or re.fullmatch(r'text/javascript1\.[0-5]', kind)
    if not classic and kind != 'module':
        return False
    return (in_head and 'render' in (attrs.get('blocking') or '').split()
            or classic and (not attrs.get('src') or not {'async', 'defer'} & attrs.keys()))


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.refs = []
        self.favicons = set()
        self.social = []
        self.buttons = []
        self.images = []
        self.sources, self.image_preloads, self.head_image_preloads = [], [], []
        self.picture_sources, self.image_sources = None, []
        self.render_stylesheets, self.blocking_scripts = [], []
        self.inline_style_bytes, self.in_screen_style = 0, False
        self.styles = self.in_style = False
        self.videos = []
        self.tracks = []
        self.video_tracks = []
        self.open_video = None
        self.links = []
        self.inline_scripts = 0
        self.in_head = False
        self.head_fields = {}
        self.title = None
        self.json_ld = []
        self.breadcrumb_data = []
        self.json_data = None
        self.books = []
        self.checkout = []
        self.x_links = 0
        self.launch_posts = 0
        self.report_links = 0
        self.cloudroom_links = 0
        self.book_cal_links = 0
        self.install_links = {url: 0 for url in INSTALL_LINKS}
        self.stylesheets, self.scripts, self.gsap = [], [], []
        self.feed(text)

    def tracks_of(self, video):
        return next((tracks for clip, tracks in zip(self.videos, self.video_tracks) if clip is video), [])

    def handle_data(self, text):
        if self.in_screen_style:
            self.inline_style_bytes += len(text.encode())
        if self.title is not None:
            self.title += text
        if self.json_data is not None:
            self.json_data += text

    def head_field(self, name, value):
        self.head_fields.setdefault(name, []).append(value or '')

    def handle_endtag(self, tag):
        if tag == 'picture':
            self.picture_sources = None
        if tag == 'style':
            self.styles |= self.in_style
            self.in_style = self.in_screen_style = False
        if tag == 'head':
            self.in_head = False
        if tag == 'title' and self.title is not None:
            self.head_field('title', self.title.strip())
            self.title = None
        if tag == 'script' and self.json_data is not None:
            self.json_ld.append(self.json_data)
            self.json_data = None
        if tag == 'video':
            self.open_video = None

    def handle_starttag(self, tag, attrs):
        names = [name for name, _ in attrs]
        duplicates = sorted({name for name in names if names.count(name) > 1})
        assert not duplicates, f'duplicate HTML attribute on <{tag}>: {", ".join(duplicates)}'
        attrs = dict(attrs)
        if tag == 'head':
            self.in_head = True
        elif tag == 'script' and attrs.get('type') == 'application/ld+json' and self.in_head and 'src' not in attrs:
            self.json_data = ''
        elif self.in_head and tag == 'title':
            self.title = ''
        elif self.in_head and tag == 'meta':
            self.head_field(attrs.get('name') or attrs.get('property'), attrs.get('content'))
        elif self.in_head and tag == 'link' and attrs.get('rel') == 'canonical':
            self.head_field('canonical', attrs.get('href'))
            return
        elif self.in_head and tag == 'link' and 'alternate' in (attrs.get('rel') or '').lower().split() \
                and attrs.get('type') == 'text/markdown':
            self.head_field('markdown alternate', attrs.get('href'))
        elif self.in_head and tag == 'link' and 'alternate' in (attrs.get('rel') or '').lower().split() \
                and attrs.get('type') == ATOM_TYPE:
            self.head_field('Atom alternate', attrs.get('href'))
        if self.in_head and tag in ('link', 'meta') and (attrs.get('about') or '').startswith('[_:breadcrumb'):
            self.breadcrumb_data.append(attrs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, 'duplicate HTML id'
            self.ids.add(attrs['id'])
        if tag == 'a' and 'data-checkout' in attrs:
            assert 'noreferrer' in (attrs.get('rel') or '').lower().split() and 'referrerpolicy' not in attrs, \
                'the checkout link needs rel="noreferrer"'
            self.checkout.append(attrs.get('href') or '')
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and 'data-book' in attrs:
            self.books.append(attrs.get('href') or '')
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') == X_ACCOUNT:
            self.x_links += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') == LAUNCH_POST:
            self.launch_posts += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') == CLOUDROOM_LINK:
            self.cloudroom_links += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') == BOOK_CAL_LINK:
            assert 'noreferrer' in (attrs.get('rel') or '').lower().split() and 'referrerpolicy' not in attrs, \
                'book calendar link needs rel="noreferrer"'
            self.book_cal_links += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') in self.install_links:
            assert 'noreferrer' in (attrs.get('rel') or '').lower().split() and 'referrerpolicy' not in attrs, \
                'install link needs rel="noreferrer"'
            self.install_links[attrs['href']] += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        elif tag == 'a' and attrs.get('href') == REPORT_LINK:
            assert 'noreferrer' in (attrs.get('rel') or '').lower().split() and 'referrerpolicy' not in attrs, \
                'Report a problem link needs rel="noreferrer"'
            self.report_links += 1
            attrs = {key: value for key, value in attrs.items() if key != 'href'}
        for key in ('href', 'src', 'poster'):
            if attrs.get(key):
                self.refs.append(attrs[key])
        for key in ('srcset', 'imagesrcset'):
            self.refs += srcset_urls(attrs.get(key))
        if tag == 'picture':
            self.picture_sources = []
        if tag == 'source':
            self.sources.append(attrs)
            if self.picture_sources is not None:
                self.picture_sources.append(attrs)
        if tag == 'link' and attrs.get('rel') == 'preload' and attrs.get('as') == 'image':
            self.image_preloads.append(attrs)
            if self.in_head:
                self.head_image_preloads.append(attrs)
        if tag == 'button':
            self.buttons.append(attrs)
            if 'data-checkout' in attrs:
                assert attrs.get('type') == 'button' and 'disabled' in attrs and not attrs.get('formaction'), \
                    'a checkout button ships disabled and posts nothing'
                self.checkout.append('')
        if tag == 'img':
            self.images.append(attrs)
            self.image_sources.append(self.picture_sources or [])
        if tag == 'video':
            self.videos.append(attrs)
            self.video_tracks.append([])
            self.open_video = len(self.videos) - 1
        if tag == 'track':
            self.tracks.append(attrs)
            if self.open_video is not None:
                self.video_tracks[self.open_video].append(attrs)
        if tag == 'a':
            self.links.append(attrs)
        rel = (attrs.get('rel') or '').lower().split()
        if (tag == 'link' and 'stylesheet' in rel and 'alternate' not in rel and 'disabled' not in attrs
                and attrs.get('href') and screen_media(attrs.get('media'))):
            self.render_stylesheets.append(attrs['href'])
        if tag == 'style':
            self.in_style = True
            self.in_screen_style = screen_media(attrs.get('media'))
        if tag == 'script' and blocks_rendering(attrs, self.in_head):
            self.blocking_scripts.append(attrs.get('src') or 'inline')
        if tag == 'script' and not attrs.get('src') and self.json_data is None:
            self.inline_scripts += 1
        if (tag == 'link' and attrs.get('rel') == 'stylesheet' and attrs.get('href') and 'disabled' not in attrs
                and attrs.get('media', 'all') in ('all', 'screen')):
            self.stylesheets.append(attrs['href'])
        if (tag == 'script' and attrs.get('src') and attrs.get('type', 'text/javascript') in ('text/javascript', 'module')
                and 'nomodule' not in attrs):
            self.scripts.append(attrs['src'])
        if tag == 'script' and 'data-gsap' in attrs:
            self.gsap.append(attrs['data-gsap'])
            self.refs.append(attrs['data-gsap'])
        if tag == 'link' and attrs.get('rel') == 'icon':
            self.favicons.add(attrs.get('href'))
        if tag == 'meta' and (attrs.get('property') == 'og:image' or attrs.get('name') == 'twitter:image'):
            self.social.append(attrs.get('content') or '')


def check_launch(landing, page):
    flat = lambda html: re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', ' ', html))).strip()
    clip = next((v for v in page.videos if 'launch-video' in (v.get('class') or '').split()), None)
    assert clip, 'the landing lost its launch video'
    assert clip.get('src') == f'/{LAUNCH_VIDEO}' and clip.get('poster') == f'/{LAUNCH_POSTER}', 'the launch video must play the pinned file over its pinned poster'
    assert clip.get('preload') == 'none' and 'autoplay' not in clip and 'loop' not in clip, 'the launch recording must be opt-in: preload="none", never autoplay'
    assert 'muted' not in clip and 'playsinline' in clip and 'controls' in clip, 'the launch video plays inline with sound, and keeps native controls without scripts'
    about = re.search(r'<p class="sr-only" id="([^"]+)">([^<]+)</p>', landing)
    assert about and clip.get('aria-describedby') == about[1] and len(re.findall(r'[.!?](?:\s|$)', about[2])) == 2, \
        'the launch video needs a two-sentence text alternative it is described by'
    assert any(t.get('kind') == 'captions' and t.get('src') == f'/{LAUNCH_CAPTIONS}' and t.get('srclang') == 'en' for t in page.tracks_of(clip)), \
        'the launch video needs its own English captions'
    play = re.search(r'<button class="launch-play" type="button" hidden>([\s\S]*?)</button>', landing)
    assert play and flat(play[1]) == LAUNCH_LABEL, f'the launch video needs one play button, hidden until the scripts run: {LAUNCH_LABEL}'
    post = re.search(r'<a class="launch-post" href="([^"]*)" data-count="x">([^<]*)</a>', landing)
    assert post and post[1] == LAUNCH_POST and post[2] == LAUNCH_POST_TEXT, f'a "{LAUNCH_POST_TEXT}" link under the player'
    hero = re.search(r'<section class="product-hero[\s\S]*?</section>\n  <section class="agent-row', landing)
    hero = hero[0] if hero else ''
    order = [hero.find(mark) for mark in ('<h1>', 'class="install-box"', 'class="product-stage"', '<figure class="launch">', 'class="app-entry"')]
    assert -1 not in order and order == sorted(order), 'the launch video sits in the hero, under its headline, install line and demo, above everything else'
    assert landing.count('<figure class="launch">') == 1 and landing.count(LAUNCH_POST) == 1, 'one launch video, one launch post link'


def check_webp(data):
    # PRIVACY: a plain WebP image only: EXIF or XMP metadata chunks could carry private details.
    assert data[:4] == b'RIFF' and data[8:12] == b'WEBP', 'invalid WebP signature'
    at = 12
    while at + 8 <= len(data):
        kind, size = data[at:at + 4], int.from_bytes(data[at + 4:at + 8], 'little')
        assert kind in (b'VP8 ', b'VP8L', b'VP8X', b'ALPH'), f'unexpected WebP chunk {kind!r}'
        at += 8 + size + (size & 1)
    assert at == len(data), 'truncated WebP'


EVIDENCE = 'docs/evidence/'


def check_png(data):
    # PRIVACY: before/after screenshots under docs/evidence/ are plain pixels: no text, EXIF or colour-profile chunks.
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'invalid PNG signature'
    at, kinds = 8, []
    while at < len(data):
        size, kind = int.from_bytes(data[at:at + 4], 'big'), data[at + 4:at + 8]
        assert kind in (b'IHDR', b'PLTE', b'IDAT', b'IEND', b'tRNS', b'sRGB', b'gAMA', b'cHRM', b'pHYs', b'bKGD'), f'unexpected PNG chunk {kind!r}'
        kinds.append(kind)
        at += 12 + size
    assert at == len(data) and kinds[0] == b'IHDR' and kinds[-1] == b'IEND', 'truncated PNG'


def avif_boxes(data, at, end):
    while at < end:
        assert at + 8 <= end, 'truncated AVIF'
        size, kind, head = int.from_bytes(data[at:at + 4], 'big'), data[at + 4:at + 8], 8
        if size == 1:
            size, head = int.from_bytes(data[at + 8:at + 16], 'big'), 16
        elif size == 0:
            size = end - at
        assert size >= head and at + size <= end, 'truncated AVIF'
        yield kind, at + head, at + size
        at += size


def check_avif(data):
    # PRIVACY: a plain AVIF still: image items only (no Exif or XMP items) and no embedded ICC profile.
    top = list(avif_boxes(data, 0, len(data)))
    kinds = [kind for kind, _, _ in top]
    assert kinds and kinds[0] == b'ftyp' and data[top[0][1]:top[0][1] + 4] == b'avif', 'invalid AVIF signature'
    assert kinds.count(b'meta') == 1 and set(kinds) <= {b'ftyp', b'meta', b'mdat', b'free'}, f'unexpected AVIF boxes {kinds}'
    _, start, end = top[kinds.index(b'meta')]
    meta = {kind: (a, b) for kind, a, b in avif_boxes(data, start + 4, end)}
    a, b = meta[b'iinf']
    wide = data[a] > 0
    entries = list(avif_boxes(data, a + 4 + (4 if wide else 2), b))
    assert len(entries) == int.from_bytes(data[a + 4:a + (8 if wide else 6)], 'big'), 'truncated AVIF item list'
    for kind, ea, _ in entries:
        assert kind == b'infe' and data[ea] in (2, 3), 'unexpected AVIF item entry'
        at = ea + 4 + (2 if data[ea] == 2 else 4) + 2
        assert data[at:at + 4] in (b'av01', b'grid'), f'unexpected AVIF item {data[at:at + 4]!r}'
    a, b = meta[b'iprp']
    for kind, pa, pb in avif_boxes(data, a, b):
        if kind == b'ipco':
            for prop, ca, _ in avif_boxes(data, pa, pb):
                assert prop != b'colr' or data[ca:ca + 4] == b'nclx', 'an AVIF with an embedded colour profile'


class Text(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.parts, self.attrs, self.shown, self.skip = [], [], [], 0
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.skip += 1
        self.attrs += [v for _, v in attrs if v]
        self.shown += [v for k, v in attrs if v and k in ('alt', 'title', 'aria-label', 'placeholder', 'value', 'content')]

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)

    def joined(self):
        return ''.join(self.parts)

    def spaced(self):
        return ' '.join(self.parts)


def guards_motion(rule):
    if not rule.lower().startswith('@media '):
        return False
    conditions = re.split(r'\s+and\s+', rule[7:].lower())
    preference = MOTION_OK.removeprefix('@media ')
    return preference in conditions and all(
        condition == preference or PHONE_QUERY.fullmatch(condition) for condition in conditions)


IMAGE_MIMES = {'.avif': 'image/avif', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml'}


def check_image_preloads(name, html, page=None, largest=None):
    page = Page(html) if page is None else page
    preloads = page.head_image_preloads
    assert len(preloads) == len(page.image_preloads), f'{name}: image preloads must live in <head>'
    candidates = []
    for i, (img, sources) in enumerate(zip(page.images, page.image_sources)):
        if sources:
            active = [source for source in sources if source.get('type') == 'image/avif'] or sources
            has_media = any(source.get('media') for source in sources)
            for source in active:
                candidates.append((i, source.get('type'), source.get('media'), source.get('srcset'), source.get('sizes'), has_media))
        else:
            candidates.append((i, None, None, img.get('srcset') or img.get('src'), img.get('sizes'), False))

    matched_sources = set()
    for preload in preloads:
        srcset = preload.get('imagesrcset') or preload.get('href')
        sizes = preload.get('imagesizes')
        kind = preload.get('type')
        media = preload.get('media')
        urls = srcset_urls(srcset)
        ext_mime = IMAGE_MIMES.get(Path(urls[0]).suffix.lower()) if urls else None
        matched = {
            (i, c_media) for i, c_type, c_media, c_srcset, c_sizes, has_media in candidates
            if srcset and srcset == c_srcset
            and sizes == c_sizes
            and (kind == c_type if c_type is not None else (kind is None or kind == ext_mime))
            and (media == c_media if c_media is not None else (media is None or has_media))
        }
        assert matched, f'{name}: image preload does not match an active <picture> source or <img>: {srcset}'
        matched_sources.update(matched)
    if largest is not None:
        assert all((i, media) in matched_sources for i, _, media, _, _, _ in candidates if i == largest), \
            f'{name}: largest eager image must be preloaded: {page.images[largest].get("src")}'


HTML_BUDGET = 60_000
CSS_BUDGET = 50_000
COMING_SOON_CHANGELOG_MAIN = '631b2670cd58b493145bd5fe12dbbe44564cc98b9c7662f62e91c7f7d3a1f0eb'
EXISTING_CSS_BYTES = {
    'index.html': 78_947,
    'changelog/index.html': 76_519,
    'drivers/index.html': 74_175,
    'team/index.html': 74_175,
    'book/index.html': 79_200,
    'faq/index.html': 78_947,
    'market/index.html': 96_000,
    'what-is-openwiz/index.html': 74_175,
    'guides/run-many-coding-agents/index.html': 74_175,
    'pricing/index.html': 74_175,
    'counters/index.html': 74_175,
    '404.html': 74_175,
    'compare/openwiz-vs-claude-code/index.html': 74_175,
    'compare/openwiz-vs-conductor/index.html': 74_175,
    'compare/openwiz-vs-devin/index.html': 74_175,
    'compare/openwiz-vs-openhands/index.html': 74_175,
    'guides/claude-code-and-codex-fleet/index.html': 74_175,
    'guides/coding-agent-orchestrator/index.html': 74_175,
    'guides/open-source-devin-alternative/index.html': 74_175,
    'guides/run-claude-code-agents-in-parallel/index.html': 74_175,
    'guides/self-hosted-coding-agents/index.html': 74_175,
    'guides/what-is-an-agent-factory/index.html': 74_175,
}
DRIVER_DIRECTORY_DECORATION = {('i', 'dot'), ('span', 'row-mark')}
VOID_ELEMENTS = frozenset('area base br col embed hr img input link meta param source track wbr'.split())
NON_TEXT_CONTENT = frozenset(('canvas', 'iframe', 'math', 'svg', 'video', 'audio', 'object'))
INERT_CONTENT = frozenset(('script', 'style'))
HEADINGS = frozenset(('h1', 'h2', 'h3', 'h4', 'h5', 'h6'))
WORD = re.compile(r"[^\W_]+(?:[’'-][^\W_]+)*")


@dataclass
class MainElement:
    tag: str
    label: str
    excluded: bool = False
    hidden: bool = False
    window_bar: bool = False
    needs_text: bool = False
    has_content: bool = False
    has_text: bool = False


class MainText(HTMLParser):
    def __init__(self, html, name):
        super().__init__()
        self.name = name
        self.stack = []
        self.mains = self.words = self.headings = self.template_depth = 0
        self.empty = []
        self.feed(html)
        self.close()
        while self.stack:
            self.finish_element()

    def handle_starttag(self, tag, attrs):
        if tag == 'template':
            self.template_depth += 1
        if self.template_depth:
            return
        attrs = dict(attrs)
        if tag == 'main':
            self.mains += 1
        if not self.stack and tag != 'main':
            return
        excluded = bool(self.stack and self.stack[-1].excluded)
        decorative = attrs.get('aria-hidden') == 'true' or (
            tag == 'i' and not attrs and self.stack and self.stack[-1].window_bar)
        hidden = 'hidden' in attrs or bool(self.stack and self.stack[-1].hidden)
        classes = (attrs.get('class') or '').split()
        directory_decoration = self.name == 'drivers/index.html' and any(
            (tag, cls) in DRIVER_DIRECTORY_DECORATION for cls in classes)
        filter_feedback = tag == 'p' and attrs.get('aria-live') == 'polite' and (
            (self.name == 'drivers/index.html' and 'dir-showing' in classes)
            or (self.name == 'market/index.html' and 'market-live' in classes)
            or (self.name == 'book/index.html' and 'book-error' in classes)
        )
        decorative = decorative or directory_decoration or filter_feedback
        if tag in VOID_ELEMENTS:
            if not excluded and not decorative and tag in ('img', 'input', 'hr', 'embed'):
                self.stack[-1].has_content = True
                if tag == 'img' and not hidden and (attrs.get('alt') or '').strip():
                    self.stack[-1].has_text = True
            return
        if tag in NON_TEXT_CONTENT and self.stack and not excluded and not decorative:
            self.stack[-1].has_content = True
        if tag in HEADINGS and not excluded and not decorative and not hidden:
            self.headings += 1
        label = f'<{tag}>' + (f' #{attrs["id"]}' if attrs.get('id') else '')
        self.stack.append(MainElement(
            tag, label,
            excluded=excluded or decorative or tag in INERT_CONTENT | NON_TEXT_CONTENT,
            hidden=hidden,
            window_bar='window-bar' in classes,
            needs_text=tag in HEADINGS or 'faq-a' in classes,
        ))

    def handle_endtag(self, tag):
        if self.template_depth:
            if tag == 'template':
                self.template_depth -= 1
            return
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index].tag == tag:
                while len(self.stack) > index:
                    self.finish_element()
                break

    def finish_element(self):
        entry = self.stack.pop()
        if entry.excluded:
            return
        if not entry.has_content or (entry.needs_text and (entry.hidden or not entry.has_text)):
            self.empty.append(entry.label)
        if self.stack and entry.has_content:
            self.stack[-1].has_content = True
            self.stack[-1].has_text |= entry.has_text and not entry.hidden

    def handle_data(self, text):
        if not self.template_depth and self.stack and not self.stack[-1].excluded and text.strip():
            entry = self.stack[-1]
            entry.has_content = True
            words = WORD.findall(text)
            entry.has_text |= bool(words)
            if not entry.hidden:
                self.words += len(words)


def is_coming_soon_changelog(root, name, html):
    if name != 'changelog/index.html':
        return False
    main = re.search(r'<main\b[^>]*>[\s\S]*?</main>', html)
    return bool(main and sha256(main[0].encode()).hexdigest() == COMING_SOON_CHANGELOG_MAIN
                and install_switch((root / 'index.html').read_text()) == 'coming-soon')


def check_page_delivery(root, name, *, indexable, page=None, report=False):
    raw = (root / name).read_bytes()
    html = raw.decode()
    page = Page(html) if page is None else page
    compressed = len(gzip.compress(raw, mtime=0))
    styles = set()
    root = root.resolve()
    for ref in page.render_stylesheets:
        url = urlsplit(urllib.parse.urljoin(SITE_URL + name, ref))
        path = (root / unquote(url.path).lstrip('/')).resolve()
        assert url.scheme == 'https' and url.netloc == 'openwiz.dev' and path.is_relative_to(root) and path.is_file(), \
            f'{name}: cannot measure render-blocking CSS: {ref}'
        styles.add(path)
    css = sum(path.stat().st_size for path in styles) + page.inline_style_bytes
    main = MainText(html, name) if indexable else None
    coming_soon = main is not None and main.words < 40 and is_coming_soon_changelog(root, name, html)
    if report:
        exception = f' (over {CSS_BUDGET} B CSS budget)' if css > CSS_BUDGET else ''
        words = f'{main.words} main words' if main is not None else ''
        if coming_soon:
            words += ' (pre-release Changelog below 40 words)'
        if words:
            words += ', '
        print(f'{name}: {words}{compressed} B gzip HTML, {css} B render-blocking CSS{exception}, '
              f'{len(page.blocking_scripts)} render-blocking scripts, {len(page.images)} images, '
              f'{len(page.image_preloads)} image preloads')
    if main is not None:
        assert main.mains == 1 and (main.words >= 40 or coming_soon), \
            f'{name}: expected one <main> with at least 40 words in built HTML'
        assert not main.empty, f'{name}: empty {", ".join(main.empty)} in <main>'
        assert main.headings, f'{name}: <main> needs a heading in built HTML'
    assert compressed <= HTML_BUDGET, f'{name}: compressed HTML is {compressed} B, over {HTML_BUDGET} B'
    limit = EXISTING_CSS_BYTES.get(name, CSS_BUDGET)
    assert css <= limit, f'{name}: render-blocking CSS is {css} B, over {limit} B (budget: {CSS_BUDGET} B)'
    assert not page.blocking_scripts, f'{name}: render-blocking script: {", ".join(page.blocking_scripts)}'
    eager = {}
    for i, img in enumerate(page.images):
        assert all(re.fullmatch(r'[1-9]\d*', img.get(dim) or '') for dim in ('width', 'height')), \
            f'{name}: image needs dimensions: {img.get("src")}'
        if (img.get('loading') or '').lower() != 'lazy':
            eager[i] = int(img['width']) * int(img['height'])
    check_image_preloads(name, html, page, max(eager, key=eager.get) if eager else None)


def check_images(root, landing, page, site_css, htmls):
    for name, base in VARIANTS.items():
        assert (root / name).stat().st_size < (root / base).stat().st_size, f'{name} is not smaller than {base}'
    assert all(name in VARIANTS or name.startswith(RETIRED_HERO_VARIANTS) for name in ART if name.endswith('.avif')), \
        'an AVIF without its pinned WebP original'
    offered = {url.removeprefix('/') for html in htmls for value in re.findall(r'\b(?:image)?srcset="([^"]*)"', html) for url in srcset_urls(value)}
    assert not set(VARIANTS) - offered, f'unused art variants: {sorted(set(VARIANTS) - offered)}'
    hero = [i for i in page.images if i.get('class') == 'factory-plate']
    assert len(hero) == 1 and hero[0].get('src') == HOME_HERO_PLATE \
        and (hero[0].get('width'), hero[0].get('height')) == HOME_HERO_DIMS \
        and hero[0].get('fetchpriority') == 'high' and 'loading' not in hero[0], \
        'the landing hero plate needs relative art/factory-hero.webp, 1344x756 dimensions, fetchpriority="high", and is never lazy'
    hero_bytes = (root / HOME_HERO_PLATE).stat().st_size
    assert hero_bytes <= HOME_HERO_MAX, f'{HOME_HERO_PLATE} is {hero_bytes} bytes, over its {HOME_HERO_MAX} byte LCP budget'
    head = Page(landing.split('</head>', 1)[0])
    preloads = [p for p in head.image_preloads
                if p.get('href') == HOME_HERO_PLATE and p.get('type') == 'image/webp' and p.get('fetchpriority') == 'high']
    assert len(head.image_preloads) == len(page.image_preloads) == len(preloads) == 1, \
        'the landing <head> must preload art/factory-hero.webp once as image/webp with fetchpriority="high"'
    for attrs in page.images:
        if attrs.get('class') not in LANDING_EAGER:
            assert attrs.get('loading') == 'lazy' and attrs.get('decoding') == 'async', \
                f'a landing image below the first phone viewport must be loading="lazy" decoding="async": {attrs.get("src")}'
    home_art = {ref.lstrip('/') for ref in page.refs if ref.lstrip('/').startswith('art/') and ref.lstrip('/').endswith(('.webp', '.avif'))}
    home_art_bytes = sum((root / name).stat().st_size for name in home_art if (root / name).is_file())
    assert home_art_bytes <= HOME_ART_BUDGET, f'homepage art is {home_art_bytes} bytes, over its {HOME_ART_BUDGET} byte budget'
    for selector, body in re.findall(r'([^{}]+)\{([^{}]*)\}', site_css):
        assert '-frames.webp' not in body or '.is-playing' in selector, f'a sprite sheet that loads before its demo plays: {selector.strip()}'


def check_homepage_guards(root, landing, page, site_js, names):
    js_gzip = len(gzip.compress((root / names['site.js']).read_bytes(), mtime=0))
    assert js_gzip <= HOME_JS_GZIP_BUDGET, f'site.js is {js_gzip} bytes gzipped, over its {HOME_JS_GZIP_BUDGET} byte budget'
    stars = re.findall(r'<span([^>]*\bdata-stars\b[^>]*)>([\s\S]*?)</span>', landing)
    assert stars and all(re.search(r'\bhidden\b', attrs) and not inner.strip() for attrs, inner in stars), \
        'homepage star count must ship hidden and empty via data-stars, never hard-coded'
    assert 'async function showStars(' in site_js and 'showStars()' in site_js, 'site.js must keep the live showStars() hook'
    assert 'product-window' not in landing, 'homepage must not render a floating terminal over the Wizzes'
    factory = re.search(r'<div class="product-stage" data-factory="clay">[\s\S]*?(?=\n    <figure class="launch">)', landing)
    assert factory, 'homepage missing carved-clay factory stage'
    factory_page = Page(factory[0])
    wiz_buttons = [b for b in factory_page.buttons if 'wiz-station' in (b.get('class') or '').split() and b.get('type') == 'button']
    assert len(wiz_buttons) >= 6, f'factory needs six focusable Wiz buttons, found {len(wiz_buttons)}'
    assert 'example run' in Text(factory[0]).spaced().lower(), 'factory story bubbles must label example runs'
    for img in factory_page.images:
        src = img.get('src') or ''
        assert src.startswith('art/') and src.endswith('.webp') and '-frames.webp' not in src, \
            f'factory image must use a relative WebP asset path: {src}'
    teaser = re.search(r'<section class="market-teaser\b[\s\S]*?</section>', landing)
    assert teaser, 'homepage missing market teaser section'
    teaser_counts = re.findall(r'<p([^>]*\bdata-market-count\b[^>]*)>([\s\S]*?)</p>', teaser[0])
    assert len(teaser_counts) == 1 and re.search(r'\bhidden\b', teaser_counts[0][0]) and not re.search(r'\d', teaser_counts[0][1]), \
        'market teaser count must ship hidden with no hard-coded listing count'
    teaser_text = Text(teaser[0]).spaced()
    assert not re.search(r'\b\d+\s+(?:listings|items|drivers|skills|tools)\b', teaser_text, re.I), \
        'market teaser must not hard-code a listing count'
    teaser_page = Page(teaser[0])
    assert teaser_page.images and all((i.get('src') or '').startswith('art/wiz/') and (i.get('src') or '').endswith('.webp') for i in teaser_page.images), \
        'market teaser must reuse relative art/wiz/ WebP sprites'
    own_html = landing.replace(FAQ, ' ', 1)
    own_html = re.sub(r'<section class="agent-row\b[\s\S]*?</section>', ' ', own_html, count=1)
    own_reader = Text(own_html)
    own_flat = re.sub(r'\s+', ' ', own_reader.spaced())
    for reading in [own_reader.joined(), own_reader.spaced()] + own_reader.shown:
        norm = re.sub(r'\s+', ' ', reading)
        hit = HOME_BANNED_CLAIMS.search(norm)
        assert not hit, f'banned homepage claim: {hit[0]!r}'
    no_note_reader = Text(own_html.replace(INSTALL_NOTE_HTML, ' ', 1))
    for reading in [no_note_reader.joined(), no_note_reader.spaced()] + no_note_reader.shown:
        hit = HOME_BANNED_SIGNED.search(re.sub(r'\s+', ' ', reading))
        assert not hit, f'banned homepage claim: {hit[0]!r}'
    for required in HOME_REQUIRED_COPY:
        assert required.lower() in own_flat.lower(), f'missing required honest homepage copy: {required}'


def check_motion(css):
    stack, at, found = [], 0, []
    for m in re.finditer(r'[{};]', css):
        chunk = css[at:m.start()]
        if m[0] == '{':
            stack.append(re.sub(r'\s*:\s*', ':', re.sub(r'\s+', ' ', re.sub(r'/\*[\s\S]*?\*/', '', chunk)).strip()))
        else:
            decl = re.sub(r'/\*[\s\S]*?\*/', '', chunk).strip().lower()
            name, _, value = decl.partition(':')
            name, value = name.strip(), value.strip().removesuffix('!important').strip()
            moving = ((name in ('animation', 'animation-name', 'transition', 'transition-property') and value != 'none')
                      or (name == 'scroll-behavior' and value == 'smooth'))
            if name == 'transition-duration':
                moving = not all(re.fullmatch(r'[+-]?(?:0+(?:\.0+)?|\.0+)(?:ms|s)', item.strip())
                                 for item in value.split(','))
            if moving and not any(p.startswith('@keyframes') or guards_motion(p) for p in stack):
                found.append(f'{" > ".join(stack)} {{{decl}}}')
            if m[0] == '}' and stack:
                stack.pop()
        at = m.end()
    assert not found, f'motion outside {MOTION_OK}: {found[:3]}'


def check_vector(data):
    svg = data.decode('utf-8').lower()
    assert svg.startswith('<svg xmlns="http://www.w3.org/2000/svg"'), 'unexpected logo SVG'
    for bad in ('<text', '<tspan', 'font', '@import', '<script', '<style', 'href', '<image', '<foreignobject'):
        assert bad not in svg, f'logo SVG must be outlined shapes only: {bad}'
    assert not re.search(r'\son[a-z]+\s*=', svg), 'logo SVG must have no event handlers'
    assert MARK in svg and OLD_MARK not in svg, 'logo SVG must use the new mark (dark cream)'


def market_get_it(url):
    parts = urlsplit(url)
    if parts.hostname == 'openwiz.dev' and parts.port in (None, 443):
        return url
    base, sep, fragment = url.partition('#')
    path, _, query = base.partition('?')
    params = [pair for pair in query.split('&') if unquote(pair.partition('=')[0]) != 'ref'] if query else []
    return path + '?' + '&'.join([*params, 'ref=openwiz']) + sep + fragment


def market_urls(path, *, cards=False):
    found = set()
    for listing in json.loads(path.read_text())['listings']:
        found.add(listing['url'])
        if cards:
            found.add(market_get_it(listing['url']))
        found.update(link['url'] for link in listing.get('links', ()))
        found.update(proof['url'] for proof in listing.get('proof', {}).values())
        package = listing.get('package')
        if isinstance(package, dict) and package.get('repository'):
            repo_url = f"https://github.com/{package['repository']}"
            found.add(repo_url)
            if package.get('version'):
                found.add(f"{repo_url}/releases/tag/v{package['version']}")
            if package.get('asset_url'):
                found.add(package['asset_url'])
        referral = listing.get('referral')
        if isinstance(referral, dict) and referral.get('url'):
            found.add(referral['url'])
    return frozenset(url for url in found if isinstance(url, str) and url.startswith('https://'))


LINK_ONLY_CATEGORIES = frozenset(('agent-cloud', 'compute', 'ci', 'model-provider'))
INSTALLABLE_CATEGORIES = frozenset(('driver', 'harness', 'skill', 'loop', 'plugin', 'tool', 'factory', 'persona'))


def listing_category(listing):
    if listing.get('contract') == 'listing.v3' and isinstance(listing.get('category'), str):
        return listing['category']
    tags = listing.get('tags', ())
    for kind in ('driver', 'harness', 'skill', 'plugin', 'loop', 'tool', 'factory', 'persona'):
        if kind in tags:
            return kind
    return tags[0] if tags else 'listing'


def listing_installable(listing):
    if listing.get('stage') == 'being-built':
        return False
    category = listing_category(listing)
    if category in LINK_ONLY_CATEGORIES:
        return False
    return bool(listing.get('package') or listing.get('preset') or category in INSTALLABLE_CATEGORIES)


def listing_page_paths(registry):
    return {f"market/{listing['id']}/index.html" for listing in json.loads(registry.read_text())['listings']}


@lru_cache(maxsize=2048)
def listing_target(html):
    return Page(html)


def check_listing_pages(root, registry, names, targets, *, _cache=None, _files=None):
    data = json.loads(registry.read_text())
    commit = data['commit']
    market = market_urls(registry)
    expected_styles = [f'/{names["tokens.css"]}', f'/{names["site.css"]}', f'/{names["market/market.css"]}']
    for listing in data['listings']:
        listing_id = listing['id']
        rel = f'market/{listing_id}/index.html'
        path = root / rel
        assert path.is_file(), f'missing listing page: {rel}'
        raw_bytes = path.read_bytes() if _files is None else _files[path]
        raw = raw_bytes.decode('utf-8')
        page = targets[path]
        assert not set(page.refs) & {f'/{name}' for name in HASHED}, f'{rel}: unfingerprinted style or script'
        assert page.stylesheets == expected_styles, f'{rel} must apply exactly {expected_styles}, got {page.stylesheets}'
        assert not page.styles, f'{rel} must not use inline <style> blocks'
        assert not page.inline_scripts, f'{rel} must not use inline scripts'
        installable = listing_installable(listing)
        expected_scripts = [f'/{names["site.js"]}'] + ([f'/{names["market/copy.js"]}'] if installable else [])
        assert page.scripts == expected_scripts, f'{rel}: unexpected scripts {page.scripts}'
        assert page.gsap == [f'/{names[GSAP]}'] and page.refs.count(f'/{names[GSAP]}') == 1, f'{rel}: missing pinned GSAP data-gsap'
        check_market_refs(root, path, page, targets, market, _cache=_cache)
        check_privacy('dist/' + rel, raw_bytes, registry)
        hrefs = {a['href'] for a in page.links if a.get('href')}
        receipt = listing.get('proof', {}).get('receipt')
        if receipt:
            expected_receipt = f"{MARKET_REPO}/blob/{commit}/{receipt['path']}"
            assert expected_receipt in hrefs, f'{rel}: receipt link must point at WizMarket index commit {commit}'
        package = listing.get('package')
        if isinstance(package, dict):
            repo_url = f"https://github.com/{package['repository']}"
            release_url = f"{repo_url}/releases/tag/v{package['version']}"
            assert repo_url in hrefs and release_url in hrefs, f'{rel}: driver page must link repository and release'
        if installable:
            copy_buttons = [b for b in page.buttons if b.get('data-wiz-copy') == f'install-line-{listing_id}']
            assert len(copy_buttons) == 1, f'{rel}: installable listing page needs one Install in Wiz button'
            assert f'Wiz, install {listing_id} from WizMarket' in raw, f'{rel}: missing exact install line'
        else:
            assert not any(b.get('data-wiz-copy') for b in page.buttons), f'{rel}: link-only listing must not render copy button'


def check_market_refs(root, path, page, pages, market, _cache=None):
    resources = list(page.refs)
    for href in (a['href'] for a in page.links if a.get('href')):
        resources.remove(href)
        check_ref(root, path, href, pages, page.favicons, market, _cache=_cache)
    for ref in resources:
        check_ref(root, path, ref, pages, page.favicons, _cache=_cache)


MARKET_TAGS = {'section', 'nav', 'h2', 'h3', 'p', 'code', 'ul', 'li', 'div', 'article', 'dl', 'dt', 'dd', 'span', 'a'}
MARKET_ATTRS = {'class', 'id', 'aria-label', 'aria-labelledby', 'data-listing', 'data-kind', 'data-status', 'data-stage'}


class MarketMarkup(HTMLParser):
    def handle_starttag(self, tag, attrs):
        if tag == 'img':
            image = dict(attrs)
            assert len(attrs) == 5 and set(image) == {'src', 'alt', 'width', 'height', 'loading'}, 'unexpected market image attributes'
            assert image['src'] in {'../' + name for name in MARKET_SPRITES}, 'unexpected market sprite'
            assert image['loading'] == 'lazy' and image['alt'].startswith('Wiz for '), 'missing market image label or lazy loading'
            return
        allowed = MARKET_ATTRS | ({'href', 'rel', 'data-count'} if tag == 'a' else set())
        assert tag in MARKET_TAGS and all(name in allowed for name, _ in attrs), 'unexpected markup in the generated Market section'
        fields = dict(attrs)
        assert fields.get('rel', 'noreferrer') == 'noreferrer', 'unexpected markup in the generated Market section'
        assert 'data-count' not in fields or fields['data-count'] in ('github', 'x'), 'unexpected markup in the generated Market section'


def check_market_markup(section):
    MarketMarkup(convert_charrefs=True).feed(section)


def split_market(built):
    start, end = MARKET
    assert built.count(start) == 1 and built.count(end) == 1, 'the built Market page has one generated section'
    before, rest = built.split(start)
    section, after = rest.split(end)
    return before + MARKET_SLOT + after, section


REACH_SLOT = '<template data-slot="reach"></template>'
REACH = ('<!-- reach:start -->', '<!-- reach:end -->')


def split_counters(built):
    start, end = COUNTERS
    assert built.count(start) == 1 and built.count(end) == 1, 'the built counters page has one generated section'
    before, rest = built.split(start)
    section, after = rest.split(end)
    return before + COUNTERS_SLOT + after, section


def split_reach(built):
    start, end = REACH
    assert built.count(start) == 1 and built.count(end) == 1, 'the built landing page has one generated reach section'
    before, rest = built.split(start)
    section, after = rest.split(end)
    return before + REACH_SLOT + after, section


def check_ref(root, source, ref, pages, favicons=(), market=None, _cache=None):
    if _cache is None:
        return verify_ref(root, source, ref, pages, favicons, market)
    if 'root' not in _cache:
        _cache['root'] = root.resolve()
    url = urlsplit(ref)
    if not (url.scheme or url.netloc or url.path.startswith('/')):
        return verify_ref(root, source, ref, pages, favicons, market, _cache['root'])
    key = (ref, ref in favicons, bool(favicons), id(market) if market is not None else None,
           id(pages) if '#' in ref else None)
    if key not in _cache:
        verify_ref(root, source, ref, pages, favicons, market, _cache['root'])
        _cache[key] = (market, pages)


def verify_ref(root, source, ref, pages, favicons, market, resolved_root=None):
    if ref.startswith('data:image/svg+xml,') and not favicons:
        svg = unquote(ref.split(',', 1)[1])
        assert re.fullmatch(r"<svg xmlns='http://www.w3.org/2000/svg' viewBox='[0-9 ]+'><path d='[A-Za-z0-9 .-]+' fill='none' stroke='#[0-9a-f]{6}' stroke-width='[0-9.]+'/></svg>", svg), 'unexpected inline SVG'
        return
    if ref in favicons:
        assert ref in ('/favicon.ico', '/favicon.svg', '/app/icon.ico', '/app/icon.svg'), 'unexpected favicon'
    url = urlsplit(ref)
    if url.scheme or url.netloc:
        if market is not None and ref in market:
            assert url.scheme == 'https' and not url.username and not url.password, 'unexpected market URL parts'
            return
        if market is not None and (ref == MARKET_REPO or ref.startswith(MARKET_REPO + '/')):
            path = unquote(url.path)
            assert re.fullmatch(r'[\x21-\x7e]+', ref) and '\\' not in path and not {'.', '..'} & set(path.split('/')), 'unexpected repository link'
            assert not url.username and not url.password and not url.query, 'unexpected external URL parts'
            return
        assert url.scheme == 'https' and url.netloc == 'github.com', 'unexpected external URL'
        assert re.match(r'^/openwizdev/(?:openwiz|OpenWiz|WizSkills|WizPlugins)(?:/|$)', url.path), 'unexpected repository link'
        assert not url.username and not url.password and not url.query, 'unexpected external URL parts'
        return
    assert not url.query, 'unexpected local query'
    path = unquote(url.path)
    target = (root / path.lstrip('/') if path.startswith('/') else source.parent / path) if path else source
    target = target.resolve()
    assert target.is_relative_to(resolved_root or root.resolve()), 'link escapes site root'
    if target.is_dir():
        target /= 'index.html'
    assert target.is_file(), f'missing local target: {ref}'
    if url.fragment:
        assert target in pages and unquote(url.fragment) in pages[target].ids, f'missing fragment: {ref}'


def check_drivers_export(built, source):
    source = fingerprinted_page(source, cta=True)
    expected = subprocess.run(['node', '--input-type=module', '-e', """
        import { readFileSync } from 'node:fs';
        import { readDrivers, withDrivers } from './scripts/drivers.mjs';
        process.stdout.write(withDrivers(readFileSync(0, 'utf8'), await readDrivers()));
    """], cwd=ROOT, input=source, text=True, stdout=subprocess.PIPE, check=True).stdout
    assert expected == built, f'export differs: {DRIVERS_PAGE}'


def check_changelog_feed(root, page):
    href = '/' + CHANGELOG_FEED
    url = SITE_URL + CHANGELOG_FEED
    assert page.head_fields.get('Atom alternate') == [href], 'changelog needs one Atom alternate in the head'
    rules = parse_headers((root / '_headers').read_text())
    assert match_headers(rules, href).get('content-type') == [ATOM_TYPE], 'missing or invalid changelog Atom content type'
    try:
        feed = ElementTree.parse(root / CHANGELOG_FEED).getroot()
    except (ElementTree.ParseError, ValueError):
        raise AssertionError('invalid changelog Atom XML') from None
    assert feed.tag == '{' + ATOM_NS['a'] + '}feed', 'invalid changelog Atom namespace or root'

    def text(node, path):
        elements = node.findall(path, ATOM_NS)
        assert len(elements) == 1 and len(elements[0]) == 0 and (elements[0].text or "").strip(), f'invalid changelog Atom {path}'
        return elements[0].text

    assert text(feed, 'a:id') == url, 'invalid changelog Atom feed id'
    text(feed, 'a:title')
    text(feed, 'a:author/a:name')
    assert [link.get('href') for link in feed.findall("a:link[@rel='self']", ATOM_NS)] == [url], 'invalid changelog Atom self link'
    dates, ids = [], set()
    for entry in feed.findall('a:entry', ATOM_NS):
        text(entry, 'a:title')
        stamp = text(entry, 'a:updated')
        assert re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T00:00:00Z', stamp), 'invalid changelog Atom entry date'
        date.fromisoformat(stamp[:10])
        dates.append(stamp)
        notes = text(entry, 'a:id')
        assert re.fullmatch(r'https://github\.com/openwizdev/OpenWiz/releases/tag/v[0-9]+\.[0-9]+\.[0-9]+', notes) and notes not in ids, \
            'changelog Atom entry ids must identify distinct releases'
        ids.add(notes)
        assert [link.get('href') for link in entry.findall("a:link[@rel='alternate']", ATOM_NS)] == [notes], \
            'changelog Atom link must point to the release notes'
        text(entry, 'a:summary')
        text(entry, 'a:content')
        assert entry.find('a:content', ATOM_NS).get('type') == 'text', 'changelog Atom content must be plain text'
    assert text(feed, 'a:updated') == max(dates, default='1970-01-01T00:00:00Z'), 'invalid changelog Atom feed date'


def section_sitemap_urls(registry):
    sitemaps = {}
    for entry in registry.values():
        if entry['indexable']:
            sitemaps.setdefault(f"sitemaps/{entry['section']}.xml", set()).add(urljoin(SITE_URL, entry['path']))
    return sitemaps


def check_sitemaps(root, registry):
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    expected = section_sitemap_urls(registry)

    def entries(file, root_tag, child_tag):
        try:
            xml = ElementTree.parse(root / file).getroot()
        except (ElementTree.ParseError, OSError) as error:
            raise AssertionError(f'{file}: missing or invalid sitemap XML') from error
        assert xml.tag == ns + root_tag and all(child.tag == ns + child_tag for child in xml), \
            f'{file}: invalid sitemap index or section sitemap'
        return xml

    index = entries('sitemap.xml', 'sitemapindex', 'sitemap')
    locations = [item.findtext(ns + 'loc') for item in index]
    assert len(locations) == len(expected) and set(locations) == {SITE_URL + file for file in expected}, \
        'sitemap index must list each nonempty section exactly once'
    assert all(len(item.findall(ns + 'loc')) == 1 for item in index), 'sitemap index needs one loc per section'
    index_dates = {item.findtext(ns + 'loc'): item.findall(ns + 'lastmod') for item in index}

    for file, urls in expected.items():
        section = entries(file, 'urlset', 'url')
        locations = [item.findtext(ns + 'loc') for item in section]
        assert len(locations) == len(urls) and set(locations) == urls, f'{file}: sitemap must list every section page exactly once'
        dates = []
        for item in section:
            assert len(item.findall(ns + 'loc')) == 1, f'{file}: sitemap URL needs one loc'
            lastmod = item.findtext(ns + 'lastmod') or ''
            assert len(item.findall(ns + 'lastmod')) == 1 and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', lastmod), \
                f'{file}: invalid sitemap lastmod'
            try:
                date.fromisoformat(lastmod)
            except ValueError as error:
                raise AssertionError(f'{file}: invalid sitemap lastmod') from error
            dates.append(lastmod)
        index_date = index_dates[SITE_URL + file]
        assert len(index_date) == 1 and index_date[0].text == max(dates), \
            f'{file}: sitemap index lastmod must match the newest page'
        check_privacy('dist/' + file, (root / file).read_bytes())


def check_breadcrumbs(name, page, entry):
    schema = 'https://schema.org/'
    type_iri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
    subject = '[_:breadcrumb]'
    expected = []
    if entry['indexable'] and entry['path'] != '/':
        expected.append({'about': subject, 'rel': type_iri, 'resource': schema + 'BreadcrumbList'})
        for position, crumb in enumerate(entry['breadcrumbs'], 1):
            item = f'[_:breadcrumb-{position}]'
            expected.extend((
                {'about': subject, 'property': schema + 'itemListElement', 'resource': item},
                {'about': item, 'rel': type_iri, 'resource': schema + 'ListItem'},
                {'about': item, 'property': schema + 'item', 'resource': urljoin(SITE_URL, crumb['path'])},
                {'about': item, 'property': schema + 'name', 'content': crumb['name']},
                {'about': item, 'property': schema + 'position', 'content': str(position),
                 'datatype': 'http://www.w3.org/2001/XMLSchema#integer'},
            ))
    assert page.breadcrumb_data == expected, f'{name}: BreadcrumbList must match the registry trail'


def check_answer_data(name, html, data, canonical):
    main = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', html)[1]
    opening = re.match(r'\s*<h1>(.*?)</h1>\s*<p>(.*?)</p>', main, re.S)
    assert opening and plain(opening[2]), f'{name}: the answer must follow the heading'

    def readable(value):
        return re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', '', value))).strip()

    about = {'@id': SITE_URL + '#software'}
    steps = re.search(r'<ol class="answer-steps">([\s\S]*?)</ol>', main)
    faq = re.search(r'<dl class="answer-faq">([\s\S]*?)</dl>', main)
    expected = []
    if steps:
        rows = re.findall(r'<li><strong>(.*?)</strong>\s*<p>(.*?)</p></li>', steps[1], re.S)
        assert rows and len(rows) == steps[1].count('<li>'), f'{name}: unreadable answer steps'
        expected.append({'@type': 'HowTo', 'url': canonical, 'about': about, 'name': readable(opening[1]),
                         'step': [{'@type': 'HowToStep', 'position': i, 'name': readable(label), 'text': readable(text)}
                                  for i, (label, text) in enumerate(rows, 1)]})
    if faq:
        rows = re.findall(r'<dt>(.*?)</dt>\s*<dd>(.*?)</dd>', faq[1], re.S)
        assert rows and len(rows) == faq[1].count('<dt>') == faq[1].count('<dd>'), f'{name}: unreadable answer questions'
        expected.append({'@type': 'FAQPage', 'url': canonical, 'about': about,
                         'mainEntity': [{'@type': 'Question', 'name': readable(question),
                                         'acceptedAnswer': {'@type': 'Answer', 'text': readable(text)}}
                                        for question, text in rows]})
    assert expected and data.get('@graph') == expected, f'{name}: answer JSON-LD must match the visible steps and questions'


def check_answer_refs(root, path, page, pages, _cache=None):
    main = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', path.read_text())[1]
    resources = list(page.refs)
    for link in Page(main).links:
        url = link.get('href')
        if not url or not urlsplit(url).scheme:
            continue
        parsed = urlsplit(url)
        assert (parsed.scheme in ('http', 'https') and parsed.hostname and not parsed.username and not parsed.password
                and 'noreferrer' in link.get('rel', '').split()), f'{path.name}: invalid answer citation'
        resources.remove(url)
    for ref in resources:
        check_ref(root, path, ref, pages, page.favicons, _cache=_cache)


def check_discovery(root, pages):
    for name in DISCOVERY_FILES | {NOT_FOUND}:
        assert (root / name).is_file(), f'missing discovery file: {name}'
    registry = discovery_registry()
    assert set(pages) == set(registry), 'discovery registry must cover every built page'
    assert set(SHARE_IMAGES) == {name for name, entry in registry.items() if entry['indexable']}, \
        'share images must cover exactly the indexable pages'
    assert len(set(SHARE_IMAGE_PINS.values())) == len(SHARE_IMAGES), 'share images must have distinct pixels'
    titles = set()
    descriptions = set()
    structured = {}
    expected_types = {'index.html': 'graph', ABOUT_PAGE: 'AboutPage', FAQ_PAGE: 'FAQPage', GUIDE_PAGE: 'HowTo'}
    for name, page in pages.items():
        fields = page.head_fields
        entry = registry[name]
        indexable = entry['indexable']
        for key, limit, seen in (('title', 60, titles), ('description', 160, descriptions)):
            values = fields.get(key, [])
            assert len(values) == 1 and 0 < len(values[0].strip()) <= limit, f'{name}: missing or invalid {key}'
            assert values[0] not in seen, f'{name}: duplicate {key}'
            seen.add(values[0])
        title, description = fields['title'][0], fields['description'][0]
        assert 'OpenWiz' in title, f'{name}: title must include OpenWiz'
        canonical = urljoin(SITE_URL, entry['path'])
        if name != NOT_FOUND:
            assert fields.get('canonical') == [canonical], f'{name}: missing or invalid canonical'
        if indexable:
            for key, value in {
                'og:type': 'website', 'og:site_name': 'OpenWiz', 'og:title': title, 'og:description': description,
                'og:url': canonical, 'twitter:site': '@openwiz', 'twitter:title': title, 'twitter:description': description,
            }.items():
                assert fields.get(key) == [value], f'{name}: missing or invalid {key}'
            file, _ = SHARE_IMAGES[name]
            image = SITE_URL + file
            for key, value in {'og:image': image, 'twitter:image': image, 'og:image:alt': entry['title'],
                               'og:image:width': '1200', 'og:image:height': '630'}.items():
                assert fields.get(key) == [value], f'{name}: missing or invalid {key}'
            assert (root / file).is_file(), f'{name}: missing share image'
            data = (root / file).read_bytes()
            check_privacy('dist/' + file, data)
            size = (int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big'))
            assert size == (1200, 630), f'{name}: share image must be 1200 × 630'
            assert not any('noindex' in rule.lower() for rule in fields.get('robots', [])), f'{name}: must be indexable'
        else:
            assert fields.get('robots') == ['noindex'], f'{name}: needs a noindex robots tag'
            if name == APP_PAGE:
                assert not page.inline_scripts, 'the app allows no inline script'
        check_breadcrumbs(name, page, entry)
        assert len(page.json_ld) == int(name in expected_types or name in ANSWER_PAGES), f'{name}: unexpected number of JSON-LD blocks'
        if page.json_ld:
            try:
                data = json.loads(page.json_ld[0])
            except ValueError as error:
                raise AssertionError(f'{name}: invalid JSON-LD') from error
            assert isinstance(data, dict) and data.get('@context') == 'https://schema.org', f'{name}: invalid JSON-LD context'
            if name in ANSWER_PAGES:
                html = (root / name).read_text()
                check_privacy('dist/' + name, html.encode())
                check_answer_data(name, html, data, canonical)
            elif name == 'index.html':
                assert isinstance(data.get('@graph'), list), f'{name}: invalid JSON-LD graph'
            else:
                assert data.get('@type') == expected_types[name] and data.get('url') == canonical, f'{name}: invalid JSON-LD type or URL'
            structured[name] = data

    graph = structured['index.html']['@graph']
    assert all(isinstance(item, dict) for item in graph), 'invalid JSON-LD graph entries'
    assert {item.get('@type') for item in graph} == {'Organization', 'WebSite', 'SoftwareApplication', 'SoftwareSourceCode'} and len(graph) == 4, \
        'the JSON-LD graph needs an organization, website, application and source code'
    entities = {item['@type']: item for item in graph}
    org, software, code = entities['Organization'], entities['SoftwareApplication'], entities['SoftwareSourceCode']
    assert ENTITY_NAME in title_of(pages['index.html']) and ENTITY_NAME in pages['index.html'].head_fields['description'][0], \
        f'the home title and description must say {ENTITY_NAME}'
    same_as = org.get('sameAs')
    assert isinstance(same_as, list) and same_as and len(set(same_as)) == len(same_as) and all(
        isinstance(url, str) and urlsplit(url).scheme == 'https' and urlsplit(url).netloc for url in same_as) and software.get('sameAs') == same_as, \
        'JSON-LD sameAs must be one list of distinct https profile URLs'
    assert {'https://github.com/openwizdev', 'https://github.com/openwizdev/OpenWiz'} <= set(same_as), 'JSON-LD sameAs needs the GitHub organization and repository'
    for entity in (org, software):
        words = entity.get('disambiguatingDescription', '')
        assert 'agent factory' in words and 'GP2X Wiz' in words, 'JSON-LD must say which OpenWiz this is'
    assert code.get('codeRepository') == 'https://github.com/openwizdev/OpenWiz' and code.get('targetProduct') == {'@id': software.get('@id')} \
        and code.get('publisher') == {'@id': org.get('@id')}, 'JSON-LD source code must name the repository and link the application'
    assert len({entity.get('@id') for entity in graph}) == 4 and all(entity.get('@id', '').startswith(SITE_URL + '#') for entity in graph), \
        'JSON-LD entities need distinct homepage @ids'
    assert all(entity.get('name') == 'OpenWiz' and entity.get('url') == SITE_URL for entity in graph), \
        'JSON-LD entities must name OpenWiz and use the homepage URL'
    logo = urlsplit(org.get('logo', ''))
    assert logo.scheme == 'https' and logo.netloc == 'openwiz.dev' and (root / logo.path.lstrip('/')).is_file(), \
        'JSON-LD organization logo must be a built site asset'
    assert software.get('description') == pages['index.html'].head_fields['description'][0], \
        'JSON-LD application description must match the homepage'
    assert org.get('@id') and software.get('publisher') == {'@id': org['@id']}, 'JSON-LD publisher must link to the organization'
    assert software.get('@id') and structured[ABOUT_PAGE].get('about') == {'@id': software['@id']}, \
        'the overview JSON-LD must link to the application'
    expected_faq = [
        {'@type': 'Question', 'name': plain(question), 'acceptedAnswer': {'@type': 'Answer', 'text': plain(answer)}}
        for _, question, _, answer in FAQ_ROWS.findall(FAQ)
    ]
    assert structured[FAQ_PAGE].get('mainEntity') == expected_faq, 'FAQ JSON-LD must match the visible questions and answers'
    guide = (root / GUIDE_PAGE).read_text()
    guide_main = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', guide)[1]
    steps = re.search(r'<ol class="guide-steps">([\s\S]*?)</ol>', guide_main)
    visible = GUIDE_STEPS.findall(steps[1]) if steps else []
    assert visible and len(visible) == steps[1].count('<li>'), 'the guide needs its numbered steps, each a name and its text'
    expected_steps = [{'@type': 'HowToStep', 'position': i, 'name': plain(name), 'text': plain(text)}
                      for i, (name, text) in enumerate(visible, 1)]
    how_to = structured[GUIDE_PAGE]
    assert how_to.get('step') == expected_steps, 'HowTo JSON-LD must match the visible steps'
    assert how_to.get('name') == GUIDE_H1 and re.findall(r'<h1>([\s\S]*?)</h1>', guide_main) == [GUIDE_H1], 'the guide h1 and HowTo name'
    assert how_to.get('description') == pages[GUIDE_PAGE].head_fields['description'][0] and how_to.get('about') == {'@id': software['@id']}, \
        'the guide JSON-LD must match its description and link to the application'
    assert not GUIDE_NEVER.search(plain(guide_main)), 'the guide names no release after OpenWiz 0.1.3'
    assert LOCAL_WAKE in plain(guide_main) and 'wakes your fleet every 10 minutes.' not in plain(guide_main), \
        'the guide says a local first fleet runs in its session, with the 10-minute job offered only after'
    assert 'href="/guides/run-many-coding-agents/">Guide: run many coding agents</a>' in (root / ABOUT_PAGE).read_text(), \
        'the overview links the guide'

    for linking in (GUIDE_PAGE, FAQ_PAGE):
        html = (root / linking).read_text()
        related = RELATED_QUESTIONS.findall(html)
        assert len(related) == 1 and {link.get('href') for link in Page(related[0]).links} == {
            registry[name]['path'] for name in ANSWER_PAGES
        }, f'{linking}: Related questions must link every answer page'

    check_sitemaps(root, registry)

    robots = (root / 'robots.txt').read_text()
    groups = robots.strip().split('\n\n')
    assert groups[0] == 'User-agent: *\nAllow: /\nDisallow: /api/' and groups[-1] == f'Sitemap: {SITE_URL}sitemap.xml', \
        'robots.txt needs a default crawler policy and sitemap'
    assert all(re.fullmatch(r'User-agent: .+\nAllow: /\nDisallow: /api/', group) for group in groups[:-1]), \
        'robots.txt must allow public pages and exclude the API for every group'
    brief = (root / 'llms.txt').read_text()
    assert DISAMBIGUATION in brief.split('\n\n')[2], 'llms.txt must say which OpenWiz this is, under its summary'
    assert 'GP2X Wiz' in plain((root / ABOUT_PAGE).read_text()), 'the overview must say which OpenWiz this is'
    full = (root / 'llms-full.txt').read_text()
    skill = (root / 'SKILL.md').read_text()
    assert brief.startswith('# OpenWiz\n\n> ') and all(
        f'\n## {section}\n' in brief for section in ('Install', 'Docs', 'Drivers', 'Skills', 'Changelog', 'Feedback', 'Links')
    ) and f'{SITE_URL}SKILL.md' in brief and f'[{GUIDE_H1}]({SITE_URL}guides/run-many-coding-agents/)' in brief.split('\n## Docs\n')[-1].split('\n## ')[0], \
        'invalid llms.txt'
    assert skill.startswith('---\nname: install-openwiz\n'), 'invalid SKILL.md'
    install_skill = re.search(
        r'^- \[Install skill\]\(https://github\.com/openwizdev/WizSkills/blob/([^/)\s]+)/skills/install/SKILL\.md\)',
        brief, re.M)
    assert install_skill, 'llms.txt must link the install skill'
    handoffs = re.findall(
        r'https://(?:github\.com/openwizdev/WizSkills/blob|raw\.githubusercontent\.com/openwizdev/WizSkills)'
        r'/([^/)\s]+)/skills/install/SKILL\.md', skill)
    assert len(handoffs) == 2 and set(handoffs) == {install_skill[1]} and f'WizSkills {install_skill[1]}:' in skill, \
        f'SKILL.md must hand off to the install skill llms.txt links (WizSkills {install_skill[1]})'
    install_guide = re.search(
        r'^- \[Install guide\]\((https://github\.com/openwizdev/OpenWiz/blob/[^/)\s]+/docs/install\.md)\)', brief, re.M)
    release = re.search(r'^- \[Release ([0-9]+\.[0-9]+\.[0-9]+)\]', brief, re.M)
    assert install_guide and release, 'llms.txt must link the install guide and the release'
    assert re.findall(r'https://github\.com/openwizdev/OpenWiz/blob/\S+', skill) == [install_guide[1]] \
        and re.findall(r'\bOpenWiz ([0-9]+\.[0-9]+\.[0-9]+)', skill) == [release[1]], \
        f'SKILL.md must name the release and install guide llms.txt links (OpenWiz {release[1]})'
    urls = [urljoin(SITE_URL, entry['path']) for entry in registry.values() if entry['indexable']]
    check_mirrors(root, pages, urls, brief, full)
    check_changelog_feed(root, pages['changelog/index.html'])


def discovery_mirrors(registry):
    return {
        page: 'index.md' if page == 'index.html' else page.removesuffix('/index.html').removesuffix('.html') + '.md'
        for page, entry in registry.items() if entry['indexable']
    }


def check_mirrors(root, pages, urls, brief, full):
    mirrors = discovery_mirrors(discovery_registry())
    rules = parse_headers((root / '_headers').read_text())
    for path in (*mirrors.values(), 'SKILL.md'):
        assert match_headers(rules, f'/{path}').get('content-type') == ['text/markdown; charset=utf-8'], \
            f'{path}: missing or invalid Markdown content type'
    brief_lines = brief.splitlines()
    copies = {}
    for name, page in pages.items():
        path = mirrors.get(name)
        links = page.head_fields.get('markdown alternate', [])
        if path is None:
            assert not links, f'{name}: unexpected Markdown alternate'
            continue
        assert (root / path).is_file(), f'missing Markdown copy: {path}'
        copy = (root / path).read_text()
        if name in ANSWER_PAGES:
            check_privacy('dist/' + path, copy.encode())
        assert copy.strip() and copy.endswith('\n'), f'{path}: empty or invalid Markdown copy'
        assert links == [f'/{path}'], f'{name}: missing or invalid Markdown alternate'
        title = page.head_fields['title'][0]
        canonical = page.head_fields['canonical'][0]
        assert any(line.startswith(f'- [{title}]({SITE_URL}{path})') for line in brief_lines), \
            f'llms.txt needs a link to {path}'
        copies[canonical] = (path, f'\n## {title}\n\nURL: {canonical}\n\n{copy}')
    assert full.startswith('# OpenWiz\n'), 'invalid llms-full.txt heading'
    offset = len('# OpenWiz\n')
    for url in urls:
        path, section = copies[url]
        assert full.startswith(section, offset), f'llms-full.txt needs the complete copy of {path} in page table order'
        offset += len(section)
    assert offset == len(full), 'llms-full.txt has unexpected content after the Markdown copies'


def check_security_txt(text, now=None):
    lines = text.splitlines()
    for line in (
        'Contact: https://github.com/openwizdev/OpenWiz/security/advisories/new',
        'Preferred-Languages: en',
        'Canonical: https://openwiz.dev/.well-known/security.txt',
        'Policy: https://github.com/openwizdev/OpenWiz/security/policy',
    ):
        assert line in lines, f'{SECURITY_TXT} missing required line: {line}'
    expires_lines = [line for line in lines if re.match(r'^expires:', line, re.I)]
    assert expires_lines, f'{SECURITY_TXT} missing Expires field'
    assert len(expires_lines) == 1, f'{SECURITY_TXT} has duplicate Expires fields'
    assert expires_lines[0].startswith('Expires:'), f'{SECURITY_TXT} Expires field must be capitalized'
    raw = expires_lines[0].removeprefix('Expires:').strip()
    assert RFC3339.fullmatch(raw), f'{SECURITY_TXT} has unparsable RFC 3339 Expires: {raw!r}'
    try:
        expires = datetime.fromisoformat(raw).astimezone(timezone.utc)
    except ValueError:
        raise AssertionError(f'{SECURITY_TXT} has unparsable RFC 3339 Expires: {raw!r}')
    if now is None:
        today = datetime.now(timezone.utc)
    elif type(now) is date:
        today = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    elif now.tzinfo is None:
        today = now.replace(tzinfo=timezone.utc)
    else:
        today = now.astimezone(timezone.utc)
    assert expires > today, f'security.txt Expires {raw} is in the past; move it about a year out'
    assert expires - today >= timedelta(days=SECURITY_TXT_MIN_DAYS), (
        f'security.txt Expires {raw} is within {SECURITY_TXT_MIN_DAYS} days; move it about a year out'
    )


def expected_deploy_commit():
    env_sha = (os.environ.get('CF_PAGES_COMMIT_SHA') or '').strip().lower()
    if env_sha:
        assert re.fullmatch(r'[0-9a-f]{40}', env_sha), 'CF_PAGES_COMMIT_SHA must be a 40-character hex SHA'
        return env_sha
    git = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, capture_output=True, text=True)
    if git.returncode == 0:
        head = git.stdout.strip().lower()
        if re.fullmatch(r'[0-9a-f]{40}', head):
            return head
    gh_sha = (os.environ.get('GITHUB_SHA') or '').strip().lower()
    if re.fullmatch(r'[0-9a-f]{40}', gh_sha):
        return gh_sha
    return '0' * 40


DOCS_SOURCES = ROOT / 'scripts/docs-sources.json'
DOCS_ARTICLE = re.compile(r'<article class="docs-article" data-docs-repository="([^"]+)" data-docs-revision="([0-9a-f]{40})">([\s\S]*?)</article>')


def docs_pages(manifest=DOCS_SOURCES):
    sources = json.loads(manifest.read_text())['sources']
    return {page['route'].lstrip('/') + 'index.html': (source['repository'], source['revision'])
            for source in sources for page in source['pages']}


def check_docs_pages(root, names, targets, manifest=DOCS_SOURCES, *, _cache=None, _files=None):
    for name, (repository, revision) in docs_pages(manifest).items():
        path = root / name
        raw_bytes = path.read_bytes() if _files is None else _files[path]
        html = raw_bytes.decode('utf-8')
        page = listing_target(html) if _files is None else targets[path]
        expected = [f'/{names["tokens.css"]}', f'/{names["site.css"]}', f'/{names[DOCS_STYLE]}']
        assert page.stylesheets == expected, f'{name} must apply exactly {expected}, got {page.stylesheets}'
        assert page.scripts == [f'/{names["site.js"]}'] and not page.inline_scripts, f'{name}: a docs page runs only site.js'
        assert html.count(FOOTER) == 1 and html.rstrip().endswith(FOOTER + '</body></html>'), f'{name} ends with the one site footer'
        articles = DOCS_ARTICLE.findall(html)
        assert len(articles) == 1, f"{name}: one docs article"
        found_repository, found_revision, article = articles[0]
        assert (found_repository, found_revision) == (repository, revision), f'{name}: the article is not from its pinned source'
        assert not re.search(r'<(?:script|style|iframe|object|embed|img|form|input)\b|\son[a-z]+\s*=', article, re.I), \
            f'{name}: source markup reached the page'
        pinned = re.compile(rf'https://github\.com/{re.escape(repository)}/(?:blob|tree)/{revision}/', re.I)
        for href in re.findall(r'<a href="([^"]*)"', article):
            ref = unescape(href)
            url = urlsplit(ref)
            if url.scheme or url.netloc:
                assert url.scheme in ('https', 'http') and url.netloc and not url.username and not url.password, \
                    f'{name}: unexpected external URL {ref}'
                if url.netloc.lower() == 'github.com' and url.path.lower().startswith(f'/{repository.lower()}/'):
                    assert pinned.match(ref) or not re.match(rf'/{re.escape(repository)}/(?:blob|tree)/', url.path, re.I), \
                        f'{name}: a source repository link off its pin: {ref}'
                continue
            assert ref.startswith(('#', '/docs/')), f'{name}: a docs link leaves the docs: {ref}'
            check_ref(root, path, ref, targets, _cache=_cache)
        for ref in page.refs:
            if not urlsplit(ref).scheme and not ref.startswith('#'):
                check_ref(root, path, ref, targets, _cache=_cache)
        check_privacy('dist/' + name, raw_bytes)


def check_site(root, registry=ROOT / 'market/registry.json', now=None, *, report_delivery=False):
    files = {p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}
    names = built_fingerprints(root)
    discovery = discovery_registry()
    mirrors = discovery_mirrors(discovery)
    sitemap_files = set(section_sitemap_urls(discovery))
    assert (root / 'market/registry.json').is_file(), 'missing market/registry.json'
    assert (root / 'market/registry.json').read_bytes() == registry.read_bytes(), 'export differs: market/registry.json'
    sizes = [(root / name).stat().st_size for name in MARKET_SPRITES]
    assert max(sizes) <= 25_000 and sum(sizes) <= 120_000, 'market sprite budget exceeded'
    if report_delivery:
        print(f'Market sprites: {max(sizes)} B largest, {sum(sizes)} B hero')
    listing_pages = listing_page_paths(registry)
    assert files == STATIC | {SHOWCASE_PAGE} | set(discovery) | set(names.values()) | set(mirrors.values()) | sitemap_files | SHARE_IMAGE_PINS.keys() | listing_pages | set(docs_pages()), \
        'unexpected or missing build output'
    deploy_commit = (root / 'deploy-commit.txt').read_text(encoding='utf-8')
    assert re.fullmatch(r'[0-9a-f]{40}\n', deploy_commit), 'invalid deploy-commit.txt'
    assert deploy_commit == expected_deploy_commit() + '\n', 'deploy-commit.txt does not match built commit'
    docs = {name: (root / name).read_text() for name in discovery}
    _cache = {}
    parsed = {name: listing_target(html) for name, html in docs.items()}
    check_discovery(root, parsed)
    pages = {root / name: parsed[name] for name in SITE_PAGES}
    targets = {root / name: parsed[name] for name in discovery}
    generated = {root / name: (root / name).read_bytes() for name in listing_pages | docs_pages().keys()}
    targets.update({path: listing_target(data.decode('utf-8')) for path, data in generated.items()})
    for name in discovery.keys() - set(ALL_PAGES):
        path = root / name
        page = parsed[name]
        for ref in page.refs:
            check_ref(root, path, ref, targets, page.favicons, _cache=_cache)
        check_privacy('dist/' + name, path.read_bytes())
        if name in mirrors:
            mirror = mirrors[name]
            check_privacy('dist/' + mirror, (root / mirror).read_bytes())
    drivers_html = (root / DRIVERS_PAGE).read_text()
    for path, page in pages.items():
        rel = path.relative_to(root).as_posix()
        assert not set(page.refs) & {f'/{name}' for name in HASHED}, 'a page uses an unfingerprinted style or script'
        expected = [f'/{names["tokens.css"]}', f'/{names["site.css"]}'] + ([f'/{names[PAGE_STYLES[rel]]}'] if rel in PAGE_STYLES else []) \
            + ([f'/{names[LOADER_STYLE]}'] if rel in LOADER_PAGES else [])
        assert page.stylesheets == expected, f'{rel} must apply exactly {expected}, got {page.stylesheets}'
        assert not page.styles, f'{rel} must not use inline <style> blocks'
        assert page.gsap == [f'/{names[GSAP]}'] and page.refs.count(f'/{names[GSAP]}') == 1, \
            f'{rel} must name the pinned GSAP once, as site.js\'s data-gsap (site.js loads it after the load event), never as a <script> or preload'
    site_js = (root / names['site.js']).read_text()
    assert "dataset.gsap" in site_js and "addEventListener('load', loadMotion" in site_js, \
        'site.js loads GSAP from data-gsap after the load event'
    page = pages[root / 'index.html']
    assert page.scripts == [f'/{names[LOADER_SCRIPT]}', f'/{names["site.js"]}', f'/{names["faq.js"]}'], \
        'the landing loads the Wiz loader before site.js, then faq.js; GSAP comes after the load event'
    for rel in LOADER_PAGES:
        assert f'/{names[LOADER_SCRIPT]}' in pages[root / rel].scripts, f'{rel} has Ask a Wiz, so it needs the Wiz loader'
    loader = sum(len((root / names[name]).read_bytes()) for name in (LOADER_STYLE, LOADER_SCRIPT))
    assert loader < LOADER_BUDGET, f'the Wiz loader is {loader} bytes, over its {LOADER_BUDGET} budget'
    assert 'prefers-reduced-motion' in (root / names[LOADER_STYLE]).read_text(), 'the Wiz loader must calm down for reduced motion'
    assert not page.inline_scripts, 'landing motion must wait for both external scripts'
    assert len(page.videos) == 2, 'expected the launch video and one spec recording'
    check_launch((root / 'index.html').read_text(), page)
    clip = next((v for v in page.videos if 'spec-video' in (v.get('class') or '').split()), {})
    assert clip.get('preload') == 'none' and 'autoplay' not in clip and 'loop' not in clip, 'spec recording must be opt-in'
    assert 'muted' in clip and 'playsinline' in clip, 'spec video must start muted inline'
    assert clip.get('poster', '').removeprefix('/') in ART, 'spec video needs a pinned poster'
    assert any(t.get('kind') == 'captions' and 'default' in t and t.get('src', '').removeprefix('/') in ART for t in page.tracks_of(clip)), 'spec video needs default captions'
    assert any(a.get('href') == clip.get('src') and 'hidden' not in a for a in page.links), 'needs a plain link to the spec video'
    for attrs in page.buttons:
        if attrs.get('class') in ('spec-play', 'launch-play'):
            assert 'hidden' in attrs, 'motion controls must wait for both scripts'
    for name, digest in VENDOR_HASHES.items():
        data = (root / names.get(name, name)).read_bytes()
        assert sha256(data).hexdigest() == digest, f'unreviewed vendor file: {name}'
    def css_refs(text):
        assert '\\' not in text, 'CSS escapes are not allowed'
        found = re.findall(r'url\(\s*([\'\"]?)(.*?)\1\s*\)', text, re.I | re.S)
        assert len(found) == len(re.findall(r'url\(', text, re.I)), 'unreadable url()'
        return [ref for _, ref in found]
    for path, page in pages.items():
        if path == root / MARKET_PAGE:
            fixed, section = (Page(part) for part in split_market(path.read_text()))
            market = market_urls(registry, cards=True)
            assert not section.books, f'a booking link outside the team page: {path.name}'
            for count, href in ((section.x_links, X_ACCOUNT), (section.cloudroom_links, CLOUDROOM_LINK), (section.report_links, REPORT_LINK), *[(n, u) for u, n in section.install_links.items()]):
                assert not count or href in market, 'unexpected external URL'
            check_market_refs(root, path, section, targets, market, _cache=_cache)
            check_market_markup(split_market(path.read_text())[1])
            page = fixed
        assert page.social and all(s.startswith(SITE_URL) and s.removeprefix(SITE_URL).split('?')[0] in (STATIC | SHARE_IMAGE_PINS.keys())
                                   for s in page.social), 'social image must be a built file on the site'
        assert path == root / TEAM_PAGE or not page.books, f'a booking link outside the team page: {path.name}'
        assert page.x_links == (2 if path == root / ABOUT_PAGE else 1), f'one X link per page, the footer\'s: {path.relative_to(root)} has {page.x_links}'
        answer_page = path.relative_to(root).as_posix() in ANSWER_PAGES
        if answer_page:
            check_answer_refs(root, path, page, targets, _cache=_cache)
        elif path == root / MARKET_PAGE:
            check_market_refs(root, path, page, targets, frozenset(), _cache=_cache)
        else:
            for ref in page.refs:
                check_ref(root, path, ref, targets, page.favicons, _cache=_cache)
        fixed = Page(re.sub(r'<main\b[^>]*>[\s\S]*?</main>', '', path.read_text())) if answer_page else page
        assert fixed.cloudroom_links == (1 if path == root / 'index.html' else 0), \
            f'CloudRoom link, the landing install box\'s only: {path.relative_to(root)} has {fixed.cloudroom_links}'
        assert all(n == (1 if path == root / 'index.html' else 0) for n in fixed.install_links.values()), \
            f'install helper/setup links, the landing install box\'s only: {path.relative_to(root)} has {fixed.install_links}'
        assert fixed.book_cal_links == (1 if path == root / BOOK_PAGE else 0), \
            f'direct calendar link, the book page\'s only: {path.relative_to(root)} has {fixed.book_cal_links}'
        assert page.report_links == 1, f'Report a problem link: {path.relative_to(root)} has {page.report_links}, not 1'
        assert page.launch_posts == (1 if path == root / 'index.html' else 0), \
            f'the launch post link, the landing launch video\'s only: {path.relative_to(root)} has {page.launch_posts}'
        for ref in css_refs(path.read_text()):
            check_ref(root, path, ref, pages, _cache=_cache)
    for path in (root / names[name] for name in ('tokens.css', 'site.css', *PAGE_STYLES.values())):
        for ref in css_refs(path.read_text()):
            check_ref(root, path, ref, pages, _cache=_cache)
    check_app(root, names, pages)
    for name in FONT_HASHES:
        data = (root / names.get(name, name)).read_bytes()
        assert sha256(data).hexdigest() == FONT_HASHES[name], 'font or licence changed; review before updating its hash'
        if name.endswith('.woff2'):
            assert data[:4] == b'wOF2', 'invalid WOFF2 signature'
        else:
            assert b'SIL OPEN FONT LICENSE' in data, 'missing OFL licence'
    tokens_css = (root / names['tokens.css']).read_text()
    faces = re.findall(r'@font-face\s*\{([^}]*)\}', tokens_css)
    assert len(faces) == 2, 'tokens.css must declare exactly Geist and GeistMono @font-face rules'
    for face in faces:
        assert re.search(r'font-display\s*:\s*optional\b', face), 'tokens.css @font-face must keep font-display: optional'
        assert f'unicode-range: {font_chars.UNICODE_RANGE};' in face, 'tokens.css @font-face must declare the subset unicode-range'
    for font in FONT_FILES:
        assert f"'/{font}'" not in tokens_css and f'"/{font}"' not in tokens_css, 'tokens.css uses an unfingerprinted font URL'
        assert f"'/{names[font]}'" in tokens_css, f'tokens.css must reference fingerprinted {font}'
    font_chars.check_font_chars(root, ROOT)
    headers = (root / '_headers').read_text()
    site_rule = re.search(r'^/\*\n((?:  .*\n?)*)', headers, re.M)
    assert site_rule, '_headers must define site-wide /* rules'
    site_lines = site_rule[1].splitlines()
    for header in SITE_HEADERS:
        assert f'  {header}' in site_lines, f'_headers /* must include {header}'
    for path in ASK_PATHS:
        rule = re.search(rf'^{re.escape(path)}\n((?:  .*\n?)*)', headers, re.M)
        lines = rule[1].splitlines() if rule else []
        assert lines == ['  ! Content-Security-Policy', f'  Content-Security-Policy: {ASK_CSP}'], \
            f'_headers must detach the site CSP for {path} and allow only Turnstile on top of it'
    assert headers.count(TURNSTILE_ORIGIN) == 2 * len(ASK_PATHS), 'only the Ask a Wiz pages may allow Turnstile'
    sec_rule = re.search(r'^/\.well-known/security\.txt\n((?:  .*\n?)*)', headers, re.M)
    assert sec_rule and '  Content-Type: text/plain; charset=utf-8' in sec_rule[1].splitlines(), \
        '_headers must serve /.well-known/security.txt as text/plain; charset=utf-8'
    for name in ('llms.txt', 'llms-full.txt', 'c76a1a01e62d088edd3789d30d6a4d29.txt'):
        assert f'/{name}\n  Content-Type: text/plain; charset=utf-8\n' in headers, f'{name} needs a plain-text content type'
    rules = parse_headers(headers)
    site_header_pairs = [(h.split(':', 1)[0].strip().lower(), h.split(':', 1)[1].strip()) for h in SITE_HEADERS]
    for file_path in sorted(p for p in root.rglob('*') if p.is_file() and p.name != '_headers'):
        rel = file_path.relative_to(root).as_posix()
        url_path = '/' if rel == 'index.html' else ('/' + rel[:-len('index.html')] if rel.endswith('/index.html') else '/' + rel)
        merged = match_headers(rules, url_path)
        want_cc = expected_cache_control(rel)
        assert merged.get('cache-control') == [want_cc], (
            f'_headers Cache-Control mismatch for {url_path}: got {merged.get("cache-control")}, want {[want_cc]}')
        for name, value in site_header_pairs:
            if url_path.startswith('/app/') and name == 'content-security-policy':
                assert merged.get(name) == [APP_CSP], f'_headers {name} mismatch for {url_path}: {merged.get(name)}'
            elif url_path.startswith('/app/') and name == 'referrer-policy':
                assert merged.get(name) == ['no-referrer'], f'_headers {name} mismatch for {url_path}: {merged.get(name)}'
            elif url_path in ('/', '/faq/') and name == 'content-security-policy':
                assert merged.get(name) == [ASK_CSP], f'_headers {name} mismatch for {url_path}: {merged.get(name)}'
            else:
                assert merged.get(name) == [value], f'_headers {name} mismatch for {url_path}: {merged.get(name)}'
    for unhashed in ('/site.js', '/tokens.css', '/app/shell.js', '/app/ember.css'):
        merged = match_headers(rules, unhashed)
        assert merged.get('cache-control') == [CACHE_HTML], (
            f'_headers must keep unhashed {unhashed} at {CACHE_HTML}, got {merged.get("cache-control")}')
    for media in ('/clip.mp4', '/clip.vtt'):
        merged = match_headers(rules, media)
        assert merged.get('cache-control') == [CACHE_MEDIA], (
            f'_headers must cache {media} as {CACHE_MEDIA}, got {merged.get("cache-control")}')
    sec_txt = (root / SECURITY_TXT).read_text()
    for line in (
        'Contact: https://github.com/openwizdev/OpenWiz/security/advisories/new',
        'Preferred-Languages: en',
        'Canonical: https://openwiz.dev/.well-known/security.txt',
        'Policy: https://github.com/openwizdev/OpenWiz/security/policy',
    ):
        assert line in sec_txt.splitlines(), f'{SECURITY_TXT} missing required line: {line}'
    assert re.search(r'^Expires: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$', sec_txt, re.M), f'{SECURITY_TXT} missing RFC 3339 Expires'
    check_security_txt(sec_txt, now=now)
    robots = (root / ROBOTS_TXT).read_text()
    for line in ('User-agent: *', 'Allow: /', 'Disallow: /api/'):
        assert line in robots.splitlines(), f'{ROBOTS_TXT} missing required line: {line}'
    landing = (root / 'index.html').read_text()
    words = re.sub(r'<[^>]*>', '', landing)
    headline = re.sub(r'<[^>]*>', '', re.search(r'<h1>([\s\S]*?)</h1>', landing)[1].replace('<br>', ' '))
    assert headline == 'Bring your own everything.', 'hero headline changed'
    flat = re.sub(r'\s+', ' ', re.sub(r'<br>', ' ', landing))
    flat = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', '', flat)))
    sub = re.search(r'<p class="sub">([\s\S]*?)</p>', landing)
    assert sub and re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', ' ', sub[1]))).strip() == 'You make the decisions. The agents run the factory.', 'hero subline changed'
    assert 'You make the decisions. The agents run the factory.' in flat, 'hero subline changed'
    for name, html in docs.items():
        reader = Text(html)
        assert not any(re.search(r'\b(?:Openwiz|openWiz|Open Wiz|OPENWIZ)\b', text)
                       for text in [reader.joined(), reader.spaced(), *reader.shown]), f'OpenWiz spelling in {name}'
    listing_copy = rendered_listing_text(registry)
    for path in pages:
        rel = path.relative_to(root).as_posix()
        reader = Text(docs[rel])
        assert not rendered_copy_banned(reader, listing_copy if rel == MARKET_PAGE else ()), f'banned word rendered in {path.name}'
        readings = [reader.joined(), reader.spaced()] + reader.attrs
        for reading in readings:
            low = re.sub(r'\s+', ' ', reading).lower()
            for text in ('illustration, not live data', 'building in public'):
                assert text not in low, f'cut copy is back in {path.name}: {text}'
    hero = re.search(r'<section class="product-hero[\s\S]*?(?=<section class="agent-row)', landing)
    assert hero, 'missing hero'
    hero_text = Text(hero[0])
    labels = re.findall(r"label: '([^']*)'", (root / names['site.js']).read_text())
    for reading in [hero_text.spaced()] + hero_text.shown + labels:
        assert not re.search(r'approv', reading, re.I), 'the hero names an approval step'
    moments = ('Answer a few questions', 'Watch your spec', 'Watch it ship')
    captions = re.findall(r'<h3>([^<]+)</h3>', landing)
    assert tuple(captions) == moments, 'the three moments must appear in order'
    assert 'The real spec of an OpenWiz-built to-do app' in flat, 'the spec video must say it is the to-do app\'s real spec'
    section = re.search(r'<section class="moments[\s\S]*?</section>', re.sub(r'<!--.*?-->', '', landing, flags=re.S))
    section = section[0] if section else ''
    links = Page(section)
    assert not links.books and not links.x_links and all(ref.startswith('/') and not ref.startswith('//') for ref in links.refs), \
        'the moments must keep visitors on the site: no link out'
    blocks = {}
    for block in re.findall(r'<li class="(?:moment-step|spec-moment)[^"]*">.*?</(?:details|div)>\s*</li>', section, re.S):
        blocks[re.search(r'<h3>([^<]+)</h3>', block)[1]] = Text(block).spaced()
    for card, texts in zip(moments, TODO_RUN):
        for text in texts:
            assert text in blocks.get(card, ''), f'the {card} moment must show the real to-do run in place: {text}'
    grill = TODO_RUN[0]
    chat = re.search(r'<div class="moment-chat"[^>]*>(.*?)</div>', section, re.S)
    panel = re.search(r'<div class="moment-panel grill-panel">(.*?)</div>', section, re.S)
    for question, answer in zip(grill[::2], grill[1::2]):
        q, a = re.escape(escape(question, quote=False)), re.escape(escape(answer, quote=False))
        assert chat and re.search(rf'<p class="ask">{q}</p>\s*<p class="reply">{a}</p>', chat[1]), \
            f'the grill bubbles must show each question with its answer: {question}'
        assert panel and re.search(rf'<p class="ask"><strong>{q}</strong>[^<]*<span>[^<]*</span></p>\s*<p class="reply">{a}</p>', panel[1]), \
            f'the expanded grill must show each question with its answer: {question}'
    ship = re.search(r'<li class="moment-step moment-ship">.*?</li>', section, re.S)
    shot = next((i for i in Page(ship[0]).images if i.get('src') == TODO_APP and (i.get('alt') or '').strip()), None) if ship else None
    assert shot, f'the Watch it ship moment lost its described capture of the live app: {TODO_APP}'
    for text in ('Illustration, not live data', 'Building in public'):
        assert text.lower() not in flat.lower(), f'cut copy is back: {text}'
    for text in STORY_COPY:
        assert text in flat, f'missing landing story copy: {text}'
    for reading in [Text(landing).spaced()] + Text(landing).shown:
        assert not any(old in reading.lower() for old in OLD_EXAMPLE), 'the old example idea is back on the landing'
    check_images(root, landing, pages[root / 'index.html'], (root / names['site.css']).read_text(), [(root / name).read_text() for name in PAGES])
    check_homepage_guards(root, landing, pages[root / 'index.html'], site_js, names)
    for attrs in pages[root / 'index.html'].images:
        if attrs.get('src') == HOME_HERO_PLATE:
            assert (attrs.get('alt') or '').strip(), f'painting without a description: {attrs.get("src")}'
    for style_name in ('site.css', *PAGE_STYLES.values()):
        check_motion((root / names[style_name]).read_text())
    check_driver_css((root / names['site.css']).read_text())
    unlabelled = check_install(landing, pages[root / 'index.html'])
    assert not re.search(r'\b\d{4}-\d{2}-\d{2}\b', words), 'dated landing promise'
    changelog, releases = split_releases((root / 'changelog/index.html').read_text())
    unlabelled = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', '', re.sub(r'<br>', ' ', unlabelled))))
    assert not re.search(r'(?<![\d.])\d+\.\d+\.\d+(?![\d.])', unlabelled), 'release version mentioned on the landing'
    for name in VECTORS:
        check_vector((root / name).read_bytes())
    total = 0
    for name in ART:
        data = (root / name).read_bytes()
        check_art(name, data)
        total += len(data) if name not in LAUNCH and name not in VARIANTS else 0
    launch = sum(len((root / name).read_bytes()) for name in LAUNCH)
    assert launch <= LAUNCH_BUDGET, f'the launch video, poster and captions are {launch} bytes, over their {LAUNCH_BUDGET} budget (Cloudflare Pages refuses files over 25 MiB)'
    assert total <= ART_BUDGET, f'art is {total} bytes, over the {ART_BUDGET} budget'
    variant = sum(len((root / name).read_bytes()) for name in ART if name.startswith('art/drivers-') and name not in VARIANTS)
    assert variant <= DRIVER_ART_BUDGET, f'the drivers art is {variant} bytes, over its {DRIVER_ART_BUDGET} budget'
    drivers_art = {name for name in ART if name.startswith('art/drivers-')}
    unused = sorted(name for name in drivers_art if f'/{name}' not in (root / DRIVERS_PAGE).read_text())
    assert not unused, f'unused drivers art: {unused}'
    check_driver_logo_files(root)
    check_drivers(landing, changelog, drivers_html, pages[root / DRIVERS_PAGE])
    site_html = {name: docs[name] for name in SITE_PAGES}
    check_drivers_nav((root / names['site.css']).read_text(), site_html)
    check_changelog(landing, changelog)
    check_releases(releases, read_releases(), install_switch(landing) == 'live')
    check_team(site_html, {name: parsed[name] for name in SITE_PAGES})
    check_pricing(site_html, {name: parsed[name] for name in SITE_PAGES})
    check_footer(site_html)
    check_faq(site_html, {name: parsed[name] for name in SITE_PAGES}, names)
    for page in pages.values():
        for img in page.images:
            src = img.get('src', '')
            assert all(re.fullmatch(r'[1-9]\d*', img.get(dim) or '') for dim in ('width', 'height')), f'image needs dimensions: {src}'
            if img.get('class') not in (*LANDING_EAGER, 'voyage-sea', 'voyage-ship'):
                assert img.get('loading') == 'lazy', f'image needs lazy loading: {src}'
    main = re.search(r'<main\b[^>]*>[\s\S]*?</main>', changelog)
    assert main and sha256(main[0].encode()).hexdigest() == CHANGELOG_MAIN, 'changelog content changed; review explicitly before updating its snapshot'
    for name, page in parsed.items():
        check_page_delivery(root, name, indexable=discovery[name]['indexable'], page=page, report=report_delivery)
    check_listing_pages(root, registry, names, targets, _cache=_cache, _files=generated)
    check_docs_pages(root, names, targets, _cache=_cache, _files=generated)


class Outline(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.links, self.items, self.styles, self.title = [], [], [], None
        self.open = []
        self.in_main = False
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get('class') or '').split()
        if tag == 'main':
            self.in_main = True
        kind = None
        if tag == 'a' and attrs.get('href'):
            kind = 'a'
        elif tag in ('title', 'style'):
            kind = tag
        elif self.in_main and tag in ('h1', 'h2', 'h3'):
            kind = tag
        elif self.in_main and tag == 'p' and 'intro' in classes:
            kind = 'intro'
        elif self.in_main and tag == 'figure':
            self.items.append(('figure', attrs, ''))
        elif self.in_main and tag == 'svg':
            self.items.append(('svg', attrs, ''))
        elif self.in_main and tag == 'section' and 'part' in classes:
            self.items.append(('part', attrs, ''))
        if kind:
            self.open.append([kind, attrs, ''])

    def handle_data(self, data):
        for item in self.open:
            item[2] += data

    def handle_endtag(self, tag):
        if tag == 'main':
            self.in_main = False
        want = {'a': 'a', 'title': 'title', 'style': 'style', 'h1': 'h1', 'h2': 'h2', 'h3': 'h3', 'p': 'intro'}.get(tag)
        if want and self.open and self.open[-1][0] == want:
            kind, attrs, text = self.open.pop()
            text = re.sub(r'\s+', ' ', text).strip()
            if kind == 'a':
                self.links.append((attrs['href'], text))
            elif kind == 'title':
                self.title = text
            elif kind == 'style':
                self.styles.append(text)
            else:
                self.items.append((kind, attrs, text))


def sentences(text):
    return [s for s in re.split(r'(?<=[.!?])\s+', text.strip()) if s]


INSTALL_LINE = 'Install OpenWiz'
INSTALL_HINT = 'Paste this into your AI helper'
INSTALL_BUTTON = {'coming-soon': 'Copy · coming soon', 'live': 'Copy'}
INSTALL_SWITCH = ('coming-soon', 'live')
INSTALL_VERSION = 'OpenWiz 0.1.3'


def landing_state():
    try:
        data = json.loads(RELEASE_SWITCH.read_text())
    except (OSError, ValueError):
        raise AssertionError('release.json: could not read the landing switch') from None
    assert isinstance(data, dict), 'release.json: expected an object'
    state = data.get('landing', 'off')
    assert state in ('on', 'off'), 'release.json: landing must be on or off'
    return state


def landing_source(source):
    versions = r'^(    <div class="hero-copy">[\s\S]*?)    <template data-landing="0\.2\.0">\n([\s\S]*?)    </template>\n'
    assert len(re.findall(versions, source, re.M)) == 1, 'index.html: expected one landing switch template'
    if landing_state() == 'off':
        return re.sub(versions, r'\1', source, flags=re.M)
    install = install_switch(source)
    return re.sub(versions, lambda match: match[2].replace(
        '<div class="install-box">', f'<div class="install-box" data-install="{install}">', 1), source, flags=re.M)


def check_install(landing, page):
    flat = lambda html: re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', '', html))).strip()
    boxes = re.findall(r'<div class="install-box"([^>]*)>([\s\S]*?)</div>\s*</div>', landing)
    assert len(boxes) == 1, 'exactly one install box'
    attrs, box = boxes[0]
    switch = re.fullmatch(r'\s*data-install="([^"]*)"\s*', attrs)
    assert switch and switch[1] in INSTALL_SWITCH, f'the install box needs its one switch, data-install = {" or ".join(INSTALL_SWITCH)}'
    lines = re.findall(r'<code class="install-line">([^<]*)</code>', box)
    shipped = landing_state() == 'on'
    install_line = 'Install OpenWiz' if shipped else INSTALL_LINE
    version = 'OpenWiz 0.2.0' if shipped else INSTALL_VERSION
    assert lines == [install_line], f'the install line must read exactly: {install_line}'
    label = re.search(r'<div class="install-box"[^>]*>\s*(<p class="install-version">([^<]*<small>[^<]*</small>)</p>)', landing)
    assert label and landing.count('install-version') == 1 and flat(label[2]) == version, f'the install box must show {version}'
    if shipped:
        assert landing.count('install-note') == 1 and '<summary>Details for developers</summary>' in box, \
            'the release install box must include the developer setup details'
    else:
        assert re.search(re.escape(INSTALL_NOTE_HTML) + r'\s*$', box) and landing.count('install-note') == 1 \
            and flat(INSTALL_NOTE_HTML) == f'Details for developers{INSTALL_NOTE}{INSTALL_PREREQS}', f'the install box must end with: {INSTALL_NOTE} {INSTALL_PREREQS}'
    hints = re.findall(r'<p class="install-hint">([\s\S]*?)</p>', box)
    assert [flat(h) for h in hints] == [INSTALL_HINT], f'the install box must say: {INSTALL_HINT}'
    labels = re.findall(r'<button class="btn install"[^>]*>([\s\S]*?)</button>', landing)
    assert len(labels) == 1 and flat(labels[0]) == INSTALL_BUTTON[switch[1]], f'the install button must read {INSTALL_BUTTON[switch[1]]} while the switch is {switch[1]}'
    installs = [b for b in page.buttons if 'install' in (b.get('class') or '').split()]
    assert len(installs) == 1, 'exactly one install button'
    assert 'disabled' in installs[0], 'the install button must ship natively disabled'
    assert not any(k.startswith('on') or k in ('form', 'formaction') for k in installs[0]), 'the install button must have no activation handler'
    rest = landing.replace(box, ' ', 1)
    reader = Text(rest)
    for reading in [reader.joined(), reader.spaced()] + reader.shown:
        assert not re.search(r'coming soon|paid plans|works today', re.sub(r'\s+', ' ', reading), re.I), 'unsettled landing claim or a second install mention'
    no_faq = Text(rest.replace(FAQ, ' ', 1))
    for reading in [no_faq.joined(), no_faq.spaced()] + no_faq.shown:
        assert not re.search(r'install', re.sub(r'\s+', ' ', reading), re.I), 'unsettled landing claim or a second install mention'
    return (landing[:label.start(1)] + landing[label.end(1):]).replace(INSTALL_NOTE_HTML, ' ', 1).replace(FAQ, ' ', 1)


def check_changelog(landing, changelog):
    home = Outline(landing)
    labels = [text for href, text in home.links if href in CHANGELOG_LINKS]
    assert labels == ['Changelog', 'Changelog'], f'the landing nav and footer must each link the Changelog: {labels}'
    assert not home.styles, 'the landing page gets no inline styles'
    for page in (landing, changelog):
        reader = Text(page)
        for reading in [reader.joined(), reader.spaced()] + reader.attrs:
            assert not re.search(r'ship\s*log', reading, re.I), 'the page is called Changelog, never ship log'
    page = Outline(changelog)
    assert page.title == 'Changelog — OpenWiz', 'the changelog page title must be Changelog'
    kinds = [kind for kind, _, _ in page.items]
    assert kinds[:1] == ['h1'] and page.items[0][2] == 'Changelog', 'the changelog heading must be Changelog'
    assert kinds == ['h1'], f'the changelog is its title, one line and the release entries, nothing else: {kinds}'
    main = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', changelog)[1]
    assert len(re.findall(r'<p class="lead">', main)) == 1 and re.fullmatch(r'<h1>Changelog</h1><p class="lead">[^<]*</p>', main), \
        'the changelog is its title, one line and the release entries, nothing else'
    check_public_names(main)
    reader = Text(main)
    for reading in [reader.joined(), reader.spaced()] + reader.attrs:
        assert not re.search(r'\d+\.\d+|\b(?:19|20)\d\d\b', reading), 'no version number or date outside the release entries'
    assert not page.styles, 'the changelog keeps its styles in an external stylesheet, never inline'


def check_public_names(html):
    reader = Text(html)
    public = '(?:' + '|'.join(sorted(PUBLIC_WIZ_NAMES)) + ')+(?:[a-z][A-Za-z]*)?'
    for reading in [reader.joined(), reader.spaced()] + reader.attrs:
        for name in re.findall(r'\bWiz[A-Z][A-Za-z]*', reading):
            assert re.fullmatch(public, name), f'a private repository is named; say "private records and tools": {name}'


def top_bar(html):
    found = re.findall(r'<header class="landing-nav wrap">[\s\S]*?</header>', html)
    assert len(found) == 1, 'a page needs exactly one landing top bar'
    return found[0]


def read_drivers(root=ROOT):
    return json.loads((root / DRIVERS_DATA).read_text())


def check_drivers_data(data, landing=None):
    assert set(data) == {'read', 'release', 'entries'}, f'the Drivers data has read, release and entries: {sorted(data)}'
    read = data['read']
    assert set(read) == {'date', 'openwiz', 'wizmarket'} and re.fullmatch(r'\d{4}-\d{2}-\d{2}', read['date']) \
        and all(re.fullmatch(r'[0-9a-f]{40}', read[key]) for key in ('openwiz', 'wizmarket')), \
        f'the Drivers data names the day it was read and the OpenWiz and WizMarket commits it was read at: {read}'
    assert data['release'] == DRIVER_RELEASE[0], f'the Drivers data names the latest release, {DRIVER_RELEASE[0]}: {data["release"]}'
    entries = data['entries']
    ids = [entry.get('id') for entry in entries]
    assert len(ids) == len(set(ids)), f'one Drivers entry per id: {sorted(i for i in ids if ids.count(i) > 1)}'
    released = f'{OPENWIZ_REPO}/tree/{DRIVER_RELEASE[1]}/adapters/'
    merged_at = f'{OPENWIZ_REPO}/tree/{read["openwiz"]}/adapters/'
    for entry in entries:
        key, state = entry.get('id'), entry.get('state')
        assert set(entry) <= DRIVER_ENTRY_KEYS and {'id', 'name', 'kind', 'state'} <= set(entry), f'{key}: unexpected or missing Drivers fields: {sorted(entry)}'
        assert re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', key) and entry['kind'] in DRIVER_KINDS and state in DRIVER_LADDER, \
            f'{key}: an id, a kind (host or harness) and a state from the ladder'
        assert isinstance(entry['name'], str) and re.fullmatch(r'[\x20-\x7e]+', entry['name']), f'{key}: a plain name'
        has = lambda field: field in entry
        for field in ('login', 'note', 'reason'):
            assert not has(field) or (isinstance(entry[field], str) and re.fullmatch(r'[\x20-\x7e]+', entry[field])), f'{key}: a plain {field}'
        for field in ('evidence', 'docs'):
            assert not has(field) or isinstance(entry[field], str), f'{key}: {field} is a URL'
        if has('kit'):
            assert set(entry['kit']) == {'date', 'url'}, f'{key}: a kit run has its date and its URL'
        if state == 'shipped':
            assert key in DRIVER_SHIPPED, f'{key} is not in a release: only {sorted(DRIVER_SHIPPED)} shipped in {DRIVER_RELEASE[0]}'
            kind, name, note, folder = DRIVER_SHIPPED[key]
            assert (entry['kind'], entry['name'], entry.get('note')) == (kind, name, note), f'{key}: shipped as a {kind}, named {name!r}, saying {note!r}'
            assert entry.get('docs') == released + folder and not has('evidence') and not has('reason'), \
                f'{key}: a shipped entry links its driver in the release, {released + folder}, and nothing else beside its kit run'
            assert 'Login: ' + entry.get('login', '') == DRIVER_LOGINS[key], f'{key}: its login line reads {DRIVER_LOGINS[key]!r}'
            if kind == 'host':
                assert entry.get('kit') == dict(zip(('date', 'url'), DRIVER_PASSED[key])), f'{key}: its kit run is {DRIVER_PASSED[key]}'
            else:
                assert not has('kit'), f'{key}: a harness has no kit run of its own; its driver does'
        else:
            assert not has('note'), f'{key}: only a shipped entry says how it runs in {DRIVER_RELEASE[0]}'
        if state == 'live':
            assert key in DRIVER_LIVE, f'{key} has no live-check receipt: only {sorted(DRIVER_LIVE)} passed live'
            kind, name, date, url = DRIVER_LIVE[key]
            assert (entry['kind'], entry['name'], entry.get('kit')) == (kind, name, {'date': date, 'url': url}), f'{key}: its live-check receipt is {date}, {url}'
            assert not has('evidence') and not has('reason') and entry.get('docs', '').startswith(merged_at), \
                f'{key}: a live-checked entry links its receipt and its merged driver at {read["openwiz"][:12]}'
        if state not in ('shipped', 'live'):
            assert not has('kit'), f'{key}: a kit run makes it {sorted(DRIVER_SHIPPED | DRIVER_LIVE)}-only; {state} has none'
            evidence = DRIVER_EVIDENCE.fullmatch(entry.get('evidence', ''))
            want = 'pull' if state in ('merged', 'review') else 'issues'
            assert evidence and evidence[1] == want, f'{key}: a {state} entry links its {"pull request" if want == "pull" else "ticket"}: {entry.get("evidence")}'
        if state == 'merged':
            assert entry.get('docs', '').startswith(merged_at), f'{key}: a merged entry links its folder on OpenWiz main at {read["openwiz"][:12]}'
        elif state not in ('shipped', 'live'):
            assert not has('docs'), f'{key}: a {state} entry has no merged folder to link'
        if state in ('held', 'parked'):
            assert entry.get('reason') == DRIVER_REASONS.get(key), f'{key}: a {state} entry gives its reason, {DRIVER_REASONS.get(key)!r}'
            if state == 'held':
                assert len(entry['reason'].split()) == 5, f'{key}: a hold gives its reason in five words'
        else:
            assert not has('reason'), f'{key}: only a held or parked entry gives a reason'
        if entry['kind'] == 'harness' and has('login'):
            assert entry['login'] == DRIVER_HARNESS_LOGIN, f'{key}: a harness row keeps its login on your machine'
        if has('docs') or has('evidence'):
            for url in (entry.get('docs'), entry.get('evidence')):
                assert url is None or re.fullmatch(r'https://github\.com/openwizdev/OpenWiz/[\x21-\x7e]+', url), f'{key}: links only the public OpenWiz repository: {url}'
        if key in DRIVER_NO_MARK:
            assert not has('logo') and not has('mark'), f'{key}: its owner\'s terms keep its mark off the page, so its name only'
        elif key in DRIVER_INLINE_MARKS:
            assert not has('logo') and has('mark') and sha256(entry['mark'].encode()).hexdigest() == DRIVER_INLINE_MARKS[key], \
                f'{key}: the landing\'s own mark, unchanged (vendor/LOBE-ICONS-LICENSE.txt)'
        else:
            assert entry.get('logo') == DRIVER_LOGO_OF.get(key) and not has('mark'), f'{key}: its one official logo, {DRIVER_LOGO_OF.get(key)}: {entry.get("logo")}'
        assert 'grok' not in (entry.get('logo', '') + entry.get('mark', '')).lower(), 'no Grok logo'
    for pinned, state in ((DRIVER_SHIPPED, 'shipped'), (DRIVER_LIVE, 'live')):
        found = {entry['id'] for entry in entries if entry['state'] == state}
        assert found == set(pinned), f'the {state} entries are exactly {sorted(pinned)}: {sorted(found)}'


class DriverRows(HTMLParser):
    VOID = ('area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'path', 'circle')

    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.rows, self.row, self.depth, self.field = [], None, 0, None
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get('class') or '').split()
        if tag == 'li' and 'row' in classes:
            self.row = {'id': attrs.get('id'), 'kind': attrs.get('data-kind'), 'state': attrs.get('data-state'), 'search': attrs.get('data-name'),
                        'classes': classes, 'name': '', 'name_alt': [], 'badge': '', 'badge_state': None, 'login': [], 'reason': [], 'note': [],
                        'links': [], 'images': [], 'svgs': 0, 'times': []}
            self.rows.append(self.row)
            self.depth = 1
            return
        if not self.row:
            return
        if tag == 'li':
            self.depth += 1
        if tag == 'img':
            self.row['images'].append((attrs.get('src') or '', attrs.get('alt') or '', ' '.join(classes)))
            if self.field == 'name':
                self.row['name_alt'].append(attrs.get('alt') or '')
        elif tag == 'svg':
            self.row['svgs'] += 1
        elif tag == 'time':
            self.row['times'].append(attrs.get('datetime'))
        elif tag == 'a':
            self.row['links'].append([attrs.get('href'), ''])
            self.field = 'link'
        elif tag == 'h4' and 'row-name' in classes:
            self.field = 'name'
        elif tag == 'p' and 'badge' in classes:
            self.row['badge_state'] = attrs.get('data-state')
            self.field = 'badge'
        elif tag == 'p' and classes and classes[0] in ('row-login', 'row-reason', 'row-note'):
            self.field = classes[0][4:]
            self.row[self.field].append('')

    def handle_data(self, data):
        if not (self.row and self.field):
            return
        if self.field == 'link':
            self.row['links'][-1][1] += data
        elif self.field in ('login', 'reason', 'note'):
            self.row[self.field][-1] += data
        else:
            self.row[self.field] += data

    def handle_endtag(self, tag):
        if not self.row:
            return
        if tag in ('a', 'h4', 'p') and not (tag == 'p' and self.field == 'link'):
            self.field = None
        if tag == 'li':
            self.depth -= 1
            if not self.depth:
                self.row = None


def driver_rows(data):
    return [entry for kind in DRIVER_KINDS for state in DRIVER_LADDER for entry in data['entries'] if entry['kind'] == kind and entry['state'] == state]


def check_driver_directory(main, data):
    section = re.findall(r'<section class="directory wrap" id="all" aria-labelledby="all-title">([\s\S]*?)</section>', main)
    assert len(section) == 1, 'the drivers page has one directory of every host and harness'
    body = section[0]
    order = [main.find(part) for part in ('class="voyage"', 'class="directory', 'class="spotlight', 'class="own-driver')]
    assert min(order) >= 0 and order == sorted(order), 'the directory comes right after the hero, before the five-check test and Write your own driver'
    assert re.findall(r'<h2 id="all-title">([^<]*)</h2>', body) == ['Hosts and harnesses'], 'the directory is headed Hosts and harnesses'
    assert [plain(x) for x in re.findall(r'<p class="dir-lead">([\s\S]*?)</p>', body)] == [DRIVER_LEAD], f'the directory lead reads {DRIVER_LEAD!r}'
    bare = re.sub(r'<span class="row-mark"><svg aria-hidden="true"[\s\S]*?</svg></span>', '<span class="row-mark"></span>', body)
    hidden = DRIVER_HIDDEN.search(re.sub(r'<label class="dir-search"><span class="sr-only">[^<]*</span>', '<label class="dir-search">', bare))
    assert not hidden, f'the directory hides nothing: every row, word and link in it is shown: {hidden[0]!r}'
    release, entries = data['release'], driver_rows(data)
    rows = DriverRows(body).rows
    assert [r['id'] for r in rows] == [e['id'] for e in entries], f'the directory lists every entry once, hosts then harnesses, each in ladder order: {[r["id"] for r in rows]}'
    assert body.count('<li') == len(rows), 'the directory holds only rows'
    for row, entry in zip(rows, entries):
        key, state = entry['id'], entry['state']
        word = DRIVER_LADDER[state][0]
        assert (row['kind'], row['state'], row['badge_state']) == (entry['kind'], state, state), f'{key}: its row carries its kind and state'
        assert tidy(row['badge']) == word, f'{key}: its badge reads exactly {word!r}: {tidy(row["badge"])!r}'
        assert row['search'] == entry['name'].lower(), f'{key}: search reads its name'
        logo = entry.get('logo')
        if logo in DRIVER_LOCKUPS:
            assert not tidy(row['name']) and row['name_alt'] == [entry['name']], f'{key}: its lockup names it'
        else:
            assert tidy(row['name']) == entry['name'], f'{key}: its row names it'
        if logo:
            assert [src for src, _, _ in row['images']] == [f'/drivers/logos/{logo}'] and not row['svgs'], f'{key}: its one logo, {logo}: {row["images"]}'
        elif entry.get('mark'):
            assert not row['images'] and row['svgs'] == 1, f'{key}: its one mark'
        else:
            assert not row['images'] and not row['svgs'], f'{key}: its name only'
        assert [tidy(x) for x in row['login']] == (['Login: ' + entry['login']] if 'login' in entry else []), f'{key}: its login line'
        assert [tidy(x) for x in row['reason']] == ([entry['reason']] if 'reason' in entry else []), f'{key}: its reason'
        assert [tidy(x) for x in row['note']] == ([entry['note']] if 'note' in entry else []), f'{key}: how it runs in {release}'
        links = []
        if 'kit' in entry:
            links.append((entry['kit']['url'], f'{"Kit run" if state == "shipped" else "Live check receipt"}, {entry["kit"]["date"]}'))
        if 'evidence' in entry:
            links.append((entry['evidence'], 'Pull request' if '/pull/' in entry['evidence'] else 'Ticket'))
        if 'docs' in entry:
            links.append((entry['docs'], 'Docs'))
        assert [(h, tidy(w)) for h, w in row['links']] == links, f'{key}: its links, each to its proof: {row["links"]}'
        assert row['times'] == ([entry['kit']['date']] if 'kit' in entry else []), f'{key}: only a kit run or receipt carries a date'
        block = re.search(rf'<li class="row[^"]*" id="{re.escape(key)}"[\s\S]*?</li>', body)[0]
        shown = tidy(re.sub(r'<[^>]+>', ' ', block)).replace(' ,', ',')
        visible = ([entry['name']] if logo not in DRIVER_LOCKUPS else []) + [word] + [x for x in (
            'Login: ' + entry['login'] if 'login' in entry else None, entry.get('reason'), entry.get('note')) if x] + [w for _, w in links]
        assert shown == ' '.join(visible), f'{key}: its row shows exactly its name, state, login, reason, note and links: {shown!r}'
        if state != 'shipped':
            said = ' '.join(x for x in [entry.get('login'), entry.get('reason')] + [w for _, w in links] if x)
            said = said.replace('Live check receipt', '') + ' ' + (word if state != 'live' else '')
            found = DRIVER_UNSHIPPED_CLAIM.search(said)
            assert not found, f'{entry["name"]} is not in a release: never say or imply it is: {found[0]!r}'
    counts = {kind: sum(e['kind'] == kind for e in entries) for kind in DRIVER_KINDS}
    groups = re.findall(r'<div class="dir-group" id="([a-z]+)" data-kind="([a-z]+)"><h3 class="dir-title" id="\1-title">([^<]*)<span class="dir-count">(\d+)</span></h3><p class="dir-sub">([^<]*)</p>', body)
    assert [(g[1], tidy(g[2]), int(g[3]), g[4]) for g in groups] == [(k, t, counts[k], s) for k, (t, s) in DRIVER_KINDS.items()] \
        and body.count('class="dir-group"') == len(DRIVER_KINDS), f'two groups, hosts then harnesses, each with its true count: {groups}'
    kinds = re.findall(r'<button type="button" data-kind="([a-z]+)" aria-pressed="(true|false)" disabled>([^<]*)<span>(\d+)</span></button>', body)
    assert [(k, tidy(w), int(n)) for k, _, w, n in kinds] == [('all', 'All', len(entries))] + [(k, t, counts[k]) for k, (t, _) in DRIVER_KINDS.items()] \
        and [p for _, p, _, _ in kinds] == ['true', 'false', 'false'], f'the kind buttons, with their true counts, ship disabled until site.js runs: {kinds}'
    chips = re.findall(r'<button type="button" data-states="([a-z ]+)" aria-pressed="false" disabled><i class="dot" data-state="([a-z]+)"></i>([^<]*)<span>(\d+)</span></button>', body)
    want = [(' '.join(f), f[0], 'Held or parked' if len(f) > 1 else DRIVER_LADDER[f[0]][0], sum(e['state'] in f for e in entries)) for f in DRIVER_FILTERS]
    assert [(s, d, tidy(w), int(n)) for s, d, w, n in chips] == [w for w in want if w[3]] and body.count('data-states=') == len(chips), \
        f'one state button per state in use, with its true count: {chips}'
    assert body.count('<input') == 1 and re.search(r'<input type="search" name="driver-search" placeholder="Search by name" autocomplete="off" spellcheck="false" disabled>', body), \
        'one search box, disabled until site.js runs'
    used = [state for state in DRIVER_LADDER if any(e['state'] == state for e in entries)]
    key = re.findall(r'<div><dt><span class="badge" data-state="([a-z]+)">([^<]*)</span></dt><dd>([^<]*)</dd></div>', body)
    assert key == [(state, *DRIVER_LADDER[state]) for state in used], f'the key says what each state in use means: {key}'
    read = re.findall(r'<p class="dir-read">([\s\S]*?)</p>', body)
    assert [plain(r) for r in read] == [f'States as of {data["read"]["date"]}, read from OpenWiz, its pull requests and its tickets.'] \
        and f'<time datetime="{data["read"]["date"]}">' in read[0], f'the directory says the day its states were read: {read}'
    notes = [plain(n) for n in re.findall(r'<p class="logo-note[^"]*">([\s\S]*?)</p>', main)]
    assert notes == [DRIVER_LOGO_NOTE], f'say once that logos show what OpenWiz runs on, not a partnership: {notes}'
    assert body.index('class="dir-groups"') < body.index('class="logo-note'), 'the logo line follows the logos'
    return {'numbers': {str(n) for n in [len(entries), *counts.values(), *(int(c[3]) for c in chips)]}
            | {part for e in entries if 'kit' in e for part in e['kit']['date'].split('-')} | set(data['read']['date'].split('-'))}


def check_drivers(landing, changelog, drivers, page, data=None):
    data = read_drivers() if data is None else data
    check_drivers_data(data, landing)
    bar = top_bar(drivers)
    current = re.findall(r'<a [^>]*aria-current="page"[^>]*>([^<]*)</a>', bar)
    assert current == ['Drivers'] and re.search(r'<a class="nav-drivers" href="/drivers/" aria-current="page" data-count="drivers">Drivers</a>', bar), \
        'the drivers top bar must mark its Drivers link aria-current="page"'
    assert bar.replace(' aria-current="page"', '') == top_bar(landing), 'the drivers top bar must be identical to the landing\'s'
    for name, html in (('landing', landing), ('Changelog', changelog)):
        links = [text for href, text in Outline(top_bar(html)).links if href in DRIVERS_LINKS]
        assert links == ['Drivers'], f'the {name} top bar needs one Drivers nav link: {links}'
    assert re.search(r'<body class="[^"]*\bdrivers-page\b', drivers), 'the drivers page body is scoped .drivers-page'
    description = re.findall(r'<meta name="description" content="([^"]*)"', drivers)
    assert len(description) == 1, 'the drivers page needs one description'
    assert not re.search(r'\b(each|every)\b[^.]*\bpass', description[0], re.I), \
        f'the drivers description must not say every driver passes: {description[0]}'
    assert not DRIVER_JARGON.search(description[0]), f'a jargon count in the drivers description: {description[0]}'
    assert not re.search(r'grok bot[^.;]*\bpass', description[0], re.I), f'Grok Bot has not passed: {description[0]}'
    assert description == [DRIVER_DESCRIPTION], f'the drivers description must say {DRIVER_DESCRIPTION}: {description}'
    assert page.scripts == [s for s in Page(landing).scripts if not s.startswith(('/faq.', '/wiz-loader/'))] and not page.inline_scripts, \
        'the drivers page loads only the site\'s footer script (site.js, which loads GSAP), never its own'
    main = re.search(r'<main\b[^>]*>[\s\S]*?</main>', drivers)
    assert main, 'the drivers page needs its main'
    main = main[0]
    assert not re.search(r'\shidden\b', main), 'nothing on the drivers page waits for a script to show'
    check_driver_explainer(main)
    check_host_pills(main)
    check_driver_start(main)
    found = check_driver_directory(main, data)
    check_driver_proof(main)
    check_driver_logos(main)
    check_driver_results(drivers, main, data)
    reader = Text(main)
    allowed = DRIVER_NUMBERS | found['numbers']
    for reading in [reader.joined(), reader.spaced()] + reader.shown:
        jargon = DRIVER_JARGON.search(re.sub(r'\b5 of 5\b', 'the kit result', re.sub(r'\s+', ' ', reading)))
        assert not jargon, f'a jargon count on the drivers page: {jargon[0]!r}'
        for number in re.findall(r'\d+', reading):
            assert number in allowed, f'invented number on the drivers page: {number}'
    said = len(DRIVER_RESULT.findall(re.sub(r'\s+', ' ', reader.spaced())))
    assert 1 <= said <= DRIVER_RESULT_MAX, f'say boat.dev\'s five-of-five result at most {DRIVER_RESULT_MAX} times on the page: {said}'
    own = re.search(r'<section class="own-driver[\s\S]*?</section>', main)
    assert own and re.findall(r'<h2 id="own-title">([^<]*)</h2>', own[0]) == [OWN_DRIVER], f'the drivers page needs its {OWN_DRIVER} section'
    own_links = re.findall(r'<a href="([^"]*)"', own[0])
    assert OPENWIZ_REPO in own_links and all(href == OPENWIZ_REPO or href.startswith(OPENWIZ_REPO + '/') or href in OWN_DRIVER_LOCAL for href in own_links), \
        f'{OWN_DRIVER} links only to the public OpenWiz repository and the Market: {own_links}'
    words = re.search(r'<dl class="own-words">([\s\S]*?)</dl>', main)
    rows = re.findall(r'<dt><code>([^<]*)</code></dt><dd>([\s\S]*?)</dd>', words[1]) if words else []
    assert [r[0] for r in rows] == list(KIT_CHECKS) and 'credential' in plain(rows[-1][1]), \
        f'{OWN_DRIVER} lists the four commands and the fifth check, token, with the credential it checks for: {rows}'
    own_copy = re.search(r'<div class="own-copy">\s*<h2[^>]*>[^<]*</h2>\s*<p>([^<]*)</p>', main)
    assert own_copy and DRIVER_COMMANDS in own_copy[1], f'{OWN_DRIVER} says a driver {DRIVER_COMMANDS!r}'
    assert not Outline(drivers).styles, 'the drivers page keeps its styles in site.css'
    check_driver_logins(main, data)
    check_driver_token(drivers, main)


def plain(html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', html)).strip()


def check_driver_start(main):
    hero = re.search(r'<section class="voyage"[\s\S]*?</section>', main)[0]
    start = re.findall(r'<div class="start" aria-labelledby="start-title">([\s\S]*?)</div>\s*<p class="voyage-jump">', hero)
    assert len(start) == 1, 'the hero says how to start one, right after what runs today'
    assert re.findall(r'<h2 class="start-title" id="start-title">([^<]*)</h2>', start[0]) == ['Start one'], 'the start part is headed Start one'
    assert re.findall(r'<code class="install-line">([^<]*)</code>', start[0]) == [INSTALL_LINE], f'the start part pastes the one install line: {INSTALL_LINE}'
    assert re.search(r'<div class="install-box" data-install="live">\s*<p class="install-hint">Paste this into your agent</p>', start[0]) \
        and re.search(r'<button class="btn install" type="button" disabled data-count="install-copy">Copy</button>', start[0]), \
        'the start part has the install box, its Copy button shipped disabled until site.js runs'
    notes = [plain(n) for n in re.findall(r'<p class="start-note">([\s\S]*?)</p>', start[0])]
    assert notes == [DRIVER_START_NOTE], f'the start part says where 0.1.3 runs agents, and how: {DRIVER_START_NOTE!r}'
    assert main.index('class="host-marks"') < main.index('class="start"'), 'what runs today comes before how to start it'
    assert re.findall(r'<a href="([^"]+)">', re.search(r'<p class="voyage-jump">([\s\S]*?)</p>', hero)[1]) == ['#all', '#kit'], \
        'the hero jumps to every host and harness, and to what the five checks prove'


def check_driver_explainer(main):
    found = re.findall(r'<div class="drivers-explainer">([\s\S]*?)</div>', main)
    assert len(found) == 1, 'the drivers page needs one explainer of what a driver is'
    hero = re.search(r'<section class="voyage"[\s\S]*?</section>', main)
    assert hero and 'class="drivers-explainer"' in hero[0], 'the driver explainer sits in the hero'
    assert 0 <= main.find('class="drivers-explainer"') < main.find('class="directory'), 'the driver explainer comes above the directory'
    text = re.sub(r'<[^>]+>', ' ', found[0])
    text = re.sub(r'\s+', ' ', unescape(text)).strip()
    sentences = [part for part in re.split(r'(?<=[.!?])\s+', text) if part]
    assert 1 <= len(sentences) <= 2, f'the driver explainer is two sentences at most: {sentences}'
    missing = [word for word in DRIVER_EXPLAINER_WORDS if not re.search(rf'\b{word}', text, re.I)]
    assert not missing, f'the driver explainer must name {missing}'
    agents, commands = text.lower().find('agents', text.find('.') + 1), text.lower().find('four commands')
    assert 0 <= agents < commands, 'under the headline, the driver explainer first says what OpenWiz\'s agents do, then the four commands'
    assert re.search(r'\bmust pass the same five-check test on its real host\b', text) and not re.search(r'\bevery\b[^.]*\bpasses\b', text), \
        'the driver explainer states the test as a requirement, never as every driver\'s result'
    listed = [word for word in KIT_CHECKS if re.search(rf'\b{word}\b', text)] + re.findall(r'<code\b', found[0])
    assert not listed, f'the command-by-command detail stays out of the hero\'s explainer: {listed}'


def check_driver_logos(main):
    used = set()
    for attrs in re.findall(r'<img\b([^>]*)>', main):
        src = (re.search(r'\bsrc="([^"]*)"', attrs) or [None, ''])[1]
        alt = (re.search(r'\balt="([^"]*)"', attrs) or [None, ''])[1]
        assert 'grok' not in (src + alt).lower(), f'no Grok logo: xAI\'s brand terms require permission: {src}'
        if src.startswith('/drivers/'):
            name = src.lstrip('/')
            assert name in DRIVER_LOGOS, f'an unpinned logo on the drivers page: {src}'
            host = DRIVER_LOGOS[name][1]
            assert host.lower() in alt.lower(), f'the logo {src} needs alt text naming {host}: {alt!r}'
            used.add(name)
    grok = re.search(r'<li class="row[^"]*" id="grok-bot"[\s\S]*?</li>', main)
    assert grok and not re.search(r'<(?:img|svg)\b', grok[0]), 'no Grok logo: Grok Bot shows its name only'
    assert used == set(DRIVER_LOGOS), f'unused drivers logos: {sorted(set(DRIVER_LOGOS) - used)}'
    assert not any('grok' in name.lower() for name in DRIVER_LOGOS), 'no Grok logo file'


def check_driver_logo_files(root):
    for name, (digest, _) in DRIVER_LOGOS.items():
        data = (root / name).read_bytes()
        assert sha256(data).hexdigest() == digest, f'a drivers logo changed bytes: {name}'
        assert len(data) <= DRIVER_LOGO_MAX, f'the drivers logo {name} is over {DRIVER_LOGO_MAX} bytes'


def check_driver_proof(main):
    spot = re.findall(r'<section class="spotlight wrap" id="kit" aria-labelledby="kit-title">[\s\S]*?</section>', main)
    assert len(spot) == 1, 'the drivers page needs one five-check test part, with boat.dev\'s run'
    spot = spot[0]
    assert re.findall(r'<h2 id="kit-title">([^<]*)</h2>', spot) == ['What a pass proves'], 'the five-check part is headed What a pass proves'
    assert len(re.findall(r'<article class="driver hero" id="kit-boat-dev"', spot)) == 1 and spot.count('<article') == 1, 'the five-check part shows boat.dev\'s run'
    assert 0 <= main.find('class="spotlight') < main.find('class="own-driver'), 'the five-check part comes before Write your own driver'
    rows = re.findall(r'<li class="proof-check" data-check="([^"]*)" data-state="([^"]*)">([\s\S]*?)</li>', spot)
    assert [(c, s) for c, s, _ in rows] == [(c, 'passed') for c, _ in PROOF_LINES], \
        f'the spotlight lists the kit\'s five checks in order, each passed: {[(c, s) for c, s, _ in rows]}'
    for (check, _, body), (_, line) in zip(rows, PROOF_LINES):
        name = re.findall(r'<code class="proof-name">([^<]*)</code>', body)
        said = re.findall(r'<span class="proof-line">([\s\S]*?)</span>', body)
        state = re.findall(r'<span class="proof-state">([^<]*)</span>', body)
        assert name == [check] and [plain(s) for s in said] == [line] and state == ['passed'], \
            f'{check}: the proof row names the check, says passed in words and explains what it proved: {line!r}'
    assert re.search(r'<img class="proof-art" src="/art/drivers-[^"]+" alt="[^"]+"', spot), 'the spotlight shows a painting of the crew'
    assert spot.index('class="proof-copy"') < spot.index('class="proof-scene"'), \
        'the spotlight\'s mark, result and five checks come before its painting (phone order)'
    head = re.search(r'<p class="driver-line">([^<]*)</p>\s*<p class="driver-date">([\s\S]*?)</p>', spot)
    assert head and head[1] == 'Passed all five checks' and plain(head[2]) == DRIVER_DATE, \
        f'the spotlight\'s headline reads Passed all five checks, then its own date line {DRIVER_DATE!r}: {head.groups() if head else None}'
    assert re.search(rf'<p class="driver-date"><a href="{re.escape(DRIVER_PASSED["boat-dev"][1])}" data-count="github">', spot), \
        f'boat.dev: its spotlight date links to its public evidence {DRIVER_PASSED["boat-dev"][1]}'
    also = re.findall(r'</ol>\s*<p class="proof-also">([\s\S]*?)</p>', spot)
    assert [plain(a) for a in also] == [DRIVER_ALSO], \
        f'boat.dev is one of three: under its five checks, the spotlight says {DRIVER_ALSO!r}: {also}'
    images = [src for src in re.findall(r'<img\b[^>]*\bsrc="([^"]+)"', main) if src.startswith('/art/')]
    twice = sorted({src for src in images if images.count(src) > 1})
    assert not twice, f'a painting shown twice on the drivers page: {twice}'


def check_host_pills(main):
    marks = re.search(r'<ul class="host-marks"[^>]*>([\s\S]*?)</ul>', main)
    assert marks, 'the hero needs its host pills'
    pills = re.findall(r'<li data-host="([^"]*)" data-state="([^"]*)">([\s\S]*?)</li>', marks[1])
    assert [p[0] for p in pills] == [p[0] for p in HOST_PILLS] and len(pills) == marks[1].count('<li'), \
        f'the host pills, in order: {[p[0] for p in pills]}'
    for (key, kind, body), (_, name, state, want) in zip(pills, HOST_PILLS):
        states = re.findall(r'<span class="host-state">([^<]*)</span>', body)
        assert states == [state], f'the {name} pill says what works today in words, {state!r}: {states}'
        assert kind == want, f'the {name} pill\'s state is {want!r}: {kind!r}'
        slots = re.findall(r'<span class="host-mark">(<img\b[^>]*>)</span>', body)
        assert len(re.findall(r'<img\b', body)) == len(slots) == 1, \
            f'the {name} pill\'s mark sits alone in its fixed-height slot: {body.strip()[:120]!r}'
        shown = plain(re.sub(r'<span class="host-state">[^<]*</span>', '', body)) or \
            ' '.join(re.findall(r'\balt="([^"]*)"', body))
        assert shown == name, f'the {name} pill names its host: {shown!r}'


def check_driver_results(drivers, main, data):
    pills = dict((k, (s, b)) for k, s, b in re.findall(r'<li data-host="([^"]*)" data-state="([^"]*)">([\s\S]*?)</li>', main))
    rows = {row['id']: row for row in DriverRows(main).rows}
    for key, (date, evidence) in DRIVER_PASSED.items():
        assert pills.get(key, ('',))[0] == 'passed', f'{key} passed the kit: shown as anything but passed in its pill: {pills.get(key)}'
        row = rows.get(key)
        assert row and row['state'] == 'shipped' and [(h, tidy(w)) for h, w in row['links']][:1] == [(evidence, f'Kit run, {date}')], \
            f'{key}: its row dates its kit run {date}, linked to its public evidence'
    assert set(pills) == {key for key, *_ in HOST_PILLS}, f'a host pill only for a shipped driver: {sorted(pills)}'
    stale = DRIVER_STALE.search(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', main)) + ' ' + ' '.join(re.findall(r'content="([^"]*)"', drivers)))
    assert not stale, f'a stale driver state word on the drivers page: {stale[0]!r}'
    only = re.search(r'\bonly (?:boat\.dev|one)\b[^.]*\bpass|\bboat\.dev is the only\b', re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', unescape(drivers))), re.I)
    assert not only, f'boat.dev is never the only one that passed: {only[0]!r}'


def check_driver_logins(main, data):
    spot = re.search(r'<section class="spotlight[\s\S]*?</section>', main)[0]
    lines = [plain(line) for line in re.findall(r'<p class="driver-login">([\s\S]*?)</p>', spot)]
    assert lines == [DRIVER_LOGINS['boat-dev']] and re.search(r'</h3>\s*<p class="driver-login">', spot), \
        f'boat.dev: its login line sits right after its name: {lines}'
    found = len(re.findall(r'class="(?:driver|row)-login"', main))
    assert found == 1 + sum('login' in entry for entry in data['entries']), f'a login line only on boat.dev\'s run and on each row that has one: {found} on the page'


def tidy(text):
    return re.sub(r'\s+', ' ', unescape(text)).strip()


def check_driver_token(drivers, main):
    rows = re.findall(r'data-check="token"[^>]*>([\s\S]*?)</li>', main) + \
        re.findall(r'<dt><code>token</code></dt><dd>([\s\S]*?)</dd>', main)
    assert len(rows) == 2, f'token is explained in the spotlight and in Write your own driver: {len(rows)}'
    for row in rows:
        assert TOKEN_CLAIM in plain(row).lower(), f'say what the token check inspected: {TOKEN_CLAIM!r}: {plain(row)!r}'
    broad = TOKEN_BROAD.search(re.sub(r'\s+', ' ', plain(drivers)) + ' ' + ' '.join(re.findall(r'content="([^"]*)"', drivers)))
    assert not broad, f'a broader token claim than the run inspected: {broad[0]!r}'


def check_pricing(htmls, pages):
    checkout = json.loads(subprocess.run(
        ['node', '--input-type=module', '-e',
         "import { readCheckout, checkoutControl } from './scripts/pricing.mjs';"
         "process.stdout.write(JSON.stringify(Object.entries(readCheckout()).map(([tier, url]) =>"
         "({tier, url, control: checkoutControl(tier, url)}))));"],
        cwd=ROOT, text=True, stdout=subprocess.PIPE, check=True).stdout)
    landing = top_bar(htmls['index.html']).replace(' aria-current="page"', '')
    current_for = {'drivers/index.html': ['Drivers'], 'changelog/index.html': ['Changelog'], PRICING_PAGE: ['Pricing']}
    for name, html in htmls.items():
        bar = top_bar(html)
        assert bar.replace(' aria-current="page"', '') == landing, f'the {name} top bar must match the landing'
        current = re.findall(r'<a [^>]*aria-current="page"[^>]*>([^<]*)</a>', bar)
        assert current == current_for.get(name, []), f'the {name} top bar marks the current page: {current}'
        expected = [entry['url'] for entry in checkout] if name == PRICING_PAGE else []
        assert html.count('data-checkout') == len(expected), f'checkout controls belong to the pricing page: {name}'
        assert pages[name].checkout == expected, f'checkout URLs must match pricing/checkout.json: {name}'
    page = htmls[PRICING_PAGE]
    assert 'data-slot="checkout-' not in page, 'the pricing page needs every checkout slot filled'
    assert not re.search(r'<(?:form|input|textarea|select)\b', page), 'the pricing page collects no payment details'
    main = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', page)[1]
    assert plain(re.search(r'<p class="pricing-lead">([\s\S]*?)</p>', main)[1]) == PRICING_LEAD, 'the pricing lead'
    cards = re.findall(r'<article class="price-card(?: price-supporter)?"[\s\S]*?</article>', main)
    assert len(cards) == 4, 'the pricing page has Free and three supporter tiers'
    lists = [tuple(plain(item) for item in re.findall(r'<li>([\s\S]*?)</li>', card)) for card in cards]
    assert lists == [PRICING_FREE, *PRICING_SUPPORTER], f'the four plans: {lists}'
    cadence = PRICING_CADENCE.search(page)
    assert not cadence, f'the release cadence and beta promises stay off the pricing page: {cadence[0]!r}'
    amounts = [plain(re.search(r'<p class="price-amount">([\s\S]*?)</p>', card)[1]) for card in cards]
    names = [plain(re.search(r'<h2[^>]*>([\s\S]*?)</h2>', card)[1]) for card in cards]
    assert names == ['Free', 'Apprentice', 'Wizard', 'Archmage'], f'the plan names: {names}'
    assert amounts == ['$0', '$0.99 per month', '$9.99 per month', '$99.99 per month'], f'the plan prices: {amounts}'
    assert 'data-checkout' not in cards[0], 'Free has no checkout control'
    for card, entry in zip(cards[1:], checkout, strict=True):
        assert f'aria-labelledby="price-{entry["tier"]}"' in card, 'each tier needs its labeled card'
        assert card.count('data-checkout') == 1 and card.count(entry['control']) == 1, \
            'each pricing page checkout control comes from pricing/checkout.json'
    assert re.search(r'<a class="price-get" href="/">Get OpenWiz</a>', cards[0]), 'Free links to the homepage'
    assert plain(re.search(r'<p class="price-note">([\s\S]*?)</p>', main)[1]) == PRICING_NOTE, 'the pricing note keeps model and host bills separate'

    def cost_paragraph(html):
        body = re.search(r'<main\b[^>]*>([\s\S]*?)</main>', html)[1]
        found = re.search(r'<h2>What it costs</h2>\s*<p>([\s\S]*?)</p>', body)
        assert found, 'What it costs'
        return plain(found[1])

    assert cost_paragraph(htmls[ABOUT_PAGE]) == ABOUT_COST, 'the overview says what it costs'
    assert cost_paragraph(htmls[GUIDE_PAGE]) == GUIDE_COST, 'the guide says what it costs'


def check_team(htmls, pages):
    for name, html in htmls.items():
        bar = top_bar(html)
        assert bar.count('class="nav-team"') == 1 and bar.count(CTA_LINK) == 1, f'the {name} top bar needs its one buy button to /team/'
        assert html.count('class="nav-team"') == 1, f'the {name} page needs exactly one buy button'
    books = [(name, href) for name, page in pages.items() for href in page.books]
    assert len(books) == 2 and all(name == TEAM_PAGE for name, _ in books), f'the site needs its two booking links, both on the team page: {books}'
    assert books[0][1] == books[1][1], f'both booking links share the one booking value: {books}'
    href = books[0][1]
    if href == BOOK_PLACEHOLDER:
        assert 'book' in pages[TEAM_PAGE].ids, 'the booking placeholder needs its id on the team page'
    else:
        url = urlsplit(href)
        assert url.scheme == 'https' and url.netloc and not url.username and not url.password, f'the booking link must be https: {href}'
    team = htmls[TEAM_PAGE]
    main_html = team.split('<main', 1)[1].split('</main>', 1)[0]
    flat = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', ' ', main_html)))
    assert not re.search(r'[$€£]\s*\d|\bper (?:month|seat|user)\b|\bpricing\b', flat, re.I), 'the team page shows no price'
    labels = re.findall(r'<a [^>]*data-book[^>]*>([^<]*)</a>', team)
    assert labels == ['Book a call', 'Book a call'], f'team page copy: both booking links read Book a call: {labels}'
    assert re.search(r'<a class="team-book" id="book" data-book href="[^"]*" data-count="book-call">', team), 'the first Book a call is #book, where the Questions link'
    description = re.search(r'<meta name="description" content="([^"]*)">', team)
    assert description and unescape(description[1]) == TEAM_DESCRIPTION, f'the team page description: {TEAM_DESCRIPTION}'
    assert not re.search(r'<(?:iframe|embed|object|form|details)\b', team) and team.count('<script') == 1, \
        'the team page adds no embed, form or script beyond site.js (which loads GSAP), and folds nothing away'
    main = team.split('<main', 1)[1].split('</main>', 1)[0]
    shown = re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]*>', ' ', main)))
    assert not TEAM_NEVER.search(shown), f'a word the team page never uses: {TEAM_NEVER.search(shown)[0]}'
    assert "'" not in shown and "'" not in ' '.join(re.findall(r'aria-label="([^"]*)"', main)), \
        'the team page uses curly apostrophes'
    assert not re.search(r'\bhidden\b|aria-hidden', re.sub(r'<button class="launch-play" type="button" hidden><span aria-hidden="true">', '', main)), 'the team page hides none of its copy'
    parts = [plain(h) for h in re.findall(r'<h2\b[^>]*>([\s\S]*?)</h2>', main)]
    assert parts == list(TEAM_PARTS), f'the team page sections, in order: {parts}'
    h1 = re.findall(r'<h1\b[^>]*>([\s\S]*?)</h1>', main)
    assert [plain(h) for h in h1] == [TEAM_HEADLINE], f'the team page headline: {h1}'
    hero = re.search(r'<div class="team wrap">([\s\S]*?)\n</div>\n', main)
    assert hero, 'the team page needs its hero'
    hero = hero[1]
    copy = re.search(r'<div class="team-copy">\s*<p class="team-kicker">([^<]*)</p>\s*<h1>[^<]*</h1>\s*<p class="team-lead">([^<]*)</p>\s*'
                     r'<a class="team-book" id="book" data-book [^>]*>Book a call</a>\s*<p class="team-needs">([^<]*)</p>\s*</div>', hero)
    assert copy and tuple(map(unescape, copy.groups())) == (TEAM_KICKER, TEAM_LEAD, TEAM_NEEDS), \
        f'the hero, in order: who it is for, the headline, what happens on the call, Book a call, what to bring: {TEAM_KICKER} / {TEAM_LEAD} / {TEAM_NEEDS}'
    page = Page(main)
    assert len(page.videos) == 1, 'the team page has one video: the launch film'
    clip = page.videos[0]
    assert hero.index('class="team-copy"') < hero.index('<figure class="launch team-film">'), 'the launch film sits in the hero, after Book a call'
    assert clip.get('class') == 'launch-video' and clip.get('src') == f'/{LAUNCH_VIDEO}' and clip.get('poster') == f'/{LAUNCH_POSTER}', \
        'the team film is the launch video over its pinned poster'
    assert clip.get('preload') == 'none' and not {'autoplay', 'loop', 'muted'} & set(clip) and 'playsinline' in clip and 'controls' in clip, \
        'the team film loads nothing until clicked, never autoplays, and plays with sound and native controls'
    assert clip.get('aria-label') == 'OpenWiz in two minutes', 'the team film needs its accessible name'
    about = re.search(r'<p class="sr-only" id="([^"]+)">([^<]+)</p>', hero)
    assert about and clip.get('aria-describedby') == about[1] and len(re.findall(r'[.!?](?:\s|$)', about[2])) == 2, \
        'the team film needs its two-sentence text alternative'
    assert [(t.get('kind'), t.get('src'), t.get('srclang')) for t in page.tracks_of(clip)] == [('captions', f'/{LAUNCH_CAPTIONS}', 'en')], \
        'the team film needs its English captions'
    play = re.search(r'<button class="launch-play" type="button" hidden>([\s\S]*?)</button>', hero)
    assert play and plain(play[1]) == LAUNCH_LABEL, f'the team film needs its one play button, hidden until site.js runs: {LAUNCH_LABEL}'
    steps = re.search(r'<section class="team-part team-call wrap" aria-labelledby="team-how">\s*'
                      r'<h2 id="team-how">[^<]*</h2>\s*<ol class="team-steps">([\s\S]*?)</ol>\s*</section>', main)
    found = re.findall(r'<li><h3>([\s\S]*?)</h3><p>([\s\S]*?)</p></li>', steps[1]) if steps else []
    assert tuple((plain(title), plain(text)) for title, text in found) == TEAM_STEPS and steps[1].count('<li') == len(TEAM_STEPS), \
        f'On the call: its three steps, in order: {TEAM_STEPS}'
    facts = re.search(r'<section class="team-part wrap" aria-labelledby="team-what">\s*<h2 id="team-what">[^<]*</h2>\s*<ul class="team-facts">([\s\S]*?)</ul>\s*</section>', main)
    items = re.findall(r'<li>([\s\S]*?)</li>', facts[1]) if facts else []
    assert tuple(plain(i) for i in items) == TEAM_FACTS, f'What you\u2019re setting up: its four true lines, in order: {TEAM_FACTS}'
    assert re.findall(r'href="([^"]*)" data-count="drivers"', facts[1]) == ['/drivers/'], 'the drivers line links to the live Drivers page, and restates no count'
    close = re.search(r'<section class="team-part team-close wrap" aria-labelledby="team-call">\s*<h2 id="team-call">[^<]*</h2>\s*'
                      r'<a class="team-book" data-book href="[^"]*" data-count="book-call">Book a call</a>\s*</section>\s*$', main)
    assert close, 'the page closes on its second Book a call'
    assert main.count('<a ') == 3 and main.count('<button') == 1, 'the team page offers Book a call twice, the Drivers link and the play button; nothing else'



def check_footer(htmls):
    for name, html in htmls.items():
        assert html.count('<footer') == 1 and html.count(FOOTER) == 1, f'the {name} page needs the one site footer'
        assert html.rstrip().endswith(FOOTER + '</body></html>'), f'the {name} page ends with the site footer'
    links = [(href, plain(text)) for href, text in re.findall(r'<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)</a>', FOOTER)]
    assert tuple(links) == FOOTER_LINKS, f'the footer links, in order: {links}'
    groups = [plain(h) for h in re.findall(r'<h2>([\s\S]*?)</h2>', FOOTER)]
    assert groups == ['Product', 'Company'], f'the footer link groups: {groups}'
    assert FOOTER_LINE in plain(FOOTER), f'the footer says {FOOTER_LINE}'
    assert plain(FOOTER).count(COUNT_NOTICE) == 1, 'the footer has one visit and click notice'
    assert '<p class="footer-wordmark">OpenWiz</p>' in FOOTER, 'the footer shows the wordmark'
    assert FOOTER.count('class="family-wiz"') == 12, 'the footer has the twelve Wizes'


def check_faq(htmls, pages, names):
    for name, html in htmls.items():
        want = FAQ_ON.get(name)
        assert html.count('class="faq ') == (1 if want else 0) and (not want or html.count(want) == 1), \
            f'the {name} page needs the one Questions section from faq.html' if want else f'the {name} page shows no Questions'
        assert (f'/{names["faq.js"]}' in pages[name].scripts) == bool(want), \
            f'the {name} page needs faq.js for its Questions' if want else f'the {name} page loads faq.js without Questions'
    assert re.search(r'</section>\n' + re.escape(FAQ + ABOUT_LINK) + '</main>', htmls['index.html']), 'the landing Questions close its main'
    faq_page = RELATED_QUESTIONS.sub('', htmls[FAQ_PAGE])
    assert re.search(re.escape(FAQ_TOP + ABOUT_LINK) + r'\s*</main>', faq_page), 'the /faq page is its Questions'
    Page(FAQ)
    title = [plain(h) for h in re.findall(r'<h2\b[^>]*>([\s\S]*?)</h2>', FAQ)] + [plain(p) for p in re.findall(r'<p class="faq-lead">([\s\S]*?)</p>', FAQ)]
    assert tuple(title) == FAQ_TITLE, f'the Questions heading and its line: {title}'
    rows = FAQ_ROWS.findall(FAQ)
    assert tuple(plain(q) for _, q, _, _ in rows) == FAQ_QUESTIONS and FAQ.count('class="faq-row"') == len(FAQ_QUESTIONS), \
        f'the Questions rows, in order: {[plain(q) for _, q, _, _ in rows]}'
    for attrs, question, answer_id, answer in rows:
        assert 'type="button"' in attrs and f'aria-controls="{answer_id}"' in attrs, \
            f'each question is a button that names its answer: {plain(question)}'
        assert re.search(r'(?:^|\s)disabled(?:\s|$)', attrs) and 'aria-expanded="true"' in attrs, \
            f'each question ships open and disabled until faq.js runs: {plain(question)}'
        assert plain(answer), f'a question without its answer: {plain(question)}'
        for href in re.findall(r'href="([^"]*)"', answer):
            assert href.startswith('/') or href in (INSTALL_GUIDE, INSTALL_GUIDE_ARM), f'an answer links off the site: {href}'
    prereqs = [plain(a) for _, q, _, a in rows if plain(q) == 'What do I need before installing?']
    assert prereqs == [FAQ_PREREQS], f'the Questions\u2019 answer to What do I need before installing?: {FAQ_PREREQS}'
    where = [plain(a) for _, q, _, a in rows if plain(q) == 'Where do my agents run?']
    assert where == [FAQ_WHERE], f'the Questions\u2019 answer to Where do my agents run?: {FAQ_WHERE}'
    cost = [plain(a) for _, q, _, a in rows if plain(q) == 'What does it cost?']
    assert cost == [FAQ_COST], f'the Questions\u2019 answer to What does it cost?: {FAQ_COST}'
    assert plain(rows[-2][3]) == FAQ_TEAM, f'the Questions’ team answer: {FAQ_TEAM}'
    assert plain(rows[-1][3]) == COUNT_NOTICE, 'the Questions use the same visit and click notice as the footer'
    assert not re.search(r'<(?:form|input|textarea)\b', FAQ), 'part 1 asks nothing: no form or input in the Questions'


def check_drivers_nav(css, pages):
    hidden = set()
    for block in re.findall(r'@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}', css):
        for selectors, body in re.findall(r'([^{}]+)\{([^{}]*)\}', block):
            if re.search(r'display\s*:\s*none', body):
                for selector in selectors.split(','):
                    hidden.update(re.findall(r'\.([\w-]+)', selector.strip().split()[-1]))
    for name, html in pages.items():
        found = re.findall(r'<a ([^>]*)href="/drivers/"[^>]*>Drivers</a>', top_bar(html))
        assert len(found) == 1, f'the {name} top bar needs one Drivers nav link'
        classes = set((re.search(r'class="([^"]*)"', found[0]) or [None, ''])[1].split())
        assert not classes & hidden, f'the {name} Drivers nav link is hidden on phones by {sorted(classes & hidden)}'


def css_rules(css, selector):
    return [body for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css) if selector in [s.strip() for s in sel.split(',')]]


def check_driver_css(css):
    slot = [re.search(r'(?<![-\w])height\s*:\s*(\d+)px', body) for body in css_rules(css, '.drivers-page .host-mark')]
    assert any(slot), 'the host pills need one fixed-height mark slot (.drivers-page .host-mark { height: …px })'
    fill = css_rules(css, '.drivers-page .host-mark img')
    assert any(re.search(r'(?<![-\w])height\s*:\s*100%', body) for body in fill), 'each host mark scales to its slot\'s height'
    for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        for one in sel.split(','):
            one = one.strip()
            if 'host-mark' in one and one != '.drivers-page .host-mark img' and re.search(r'img|host-(?:icon|tile|lockup)\b', one):
                assert not re.search(r'(?<![-\w])(?:height|max-height|width)\s*:\s*\d', body), \
                    f'a host mark sized apart from its slot, so the pills are uneven: {one}'
    for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        if re.search(r'\.(?:rows?|row-[a-z]+|dir-groups?|dir-states|dir-key|badge|logo-note)\b', sel):
            filtered = all(one.strip().endswith('[hidden]') for one in sel.split(','))
            assert filtered and re.fullmatch(r'\s*display\s*:\s*none;?\s*', body) or \
                not re.search(r'display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d])|font-size\s*:\s*0', body), \
                f'nothing in the directory is hidden by a style, beyond the rows the filter marks hidden: {sel.strip()}'
    for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        if re.search(r'host-(?:tile|lockup|icon)\b|spot-logo|row-lockup|row-icon|host-mark img|row-mark (?:img|svg)', sel):
            assert not re.search(r'(?<![-\w])(?:border-radius|clip-path|overflow|object-fit|mask)\s*:', body), \
                f'a logo clipped or cropped; official marks show whole: {sel.strip()}'
    phone = [b for q, b in re.findall(r'@media\s*\(max-width:\s*(\d+)px\)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}', css) if int(q) <= 760]
    ratios = [r for block in phone for body in css_rules(block, '.drivers-page .proof-scene')
              for r in re.findall(r'aspect-ratio\s*:\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)', body)]
    assert ratios and float(ratios[-1][0]) / float(ratios[-1][1]) > 1672 / 941, \
        f'on a phone the spotlight\'s painting follows as a shorter supporting image: {ratios}'
    for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        if re.search(r'\.proof-(?:scene|copy)\b', sel):
            assert not re.search(r'(?<![-\w])order\s*:', body), f'the spotlight keeps its reading order on a phone: {sel.strip()}'
    for rule in re.findall(r'[^{}]*\.drivers-page[^{}]*\{[^{}]*\}', css):
        for size in re.findall(r'font(?:-size)?\s*:[^;}]*?(\d+(?:\.\d+)?)px', rule):
            assert float(size) >= DRIVER_MIN_FONT, f'drivers-page text under {DRIVER_MIN_FONT}px: {rule.strip()[:120]}'
        selector = rule.split('{')[0]
        if re.search(r'text-transform\s*:\s*uppercase', rule) or re.search(r'\bh4\b', selector):
            tracking = re.findall(r'letter-spacing\s*:\s*(-?\d*\.?\d+)em', rule)
            if re.search(r'text-transform\s*:\s*uppercase', rule):
                assert tracking, f'an uppercase drivers-page label needs its tracking: {rule.strip()[:120]}'
            for value in tracking:
                assert float(value) >= DRIVER_LABEL_TRACKING, f'an uppercase drivers-page label needs tracking of {DRIVER_LABEL_TRACKING}em or more: {rule.strip()[:120]}'


def split_releases(built):
    start, end = RELEASES
    assert built.count(start) == 1 and built.count(end) == 1, 'the built Changelog has one generated Releases section'
    before, rest = built.split(start)
    section, after = rest.split(end)
    assert after.startswith('</main>'), 'the generated Releases section closes the Changelog\'s main'
    return before + after, section


def install_switch(landing):
    found = re.findall(r'<div class="install-box" data-install="([^"]*)"', landing)
    assert len(found) == 1, 'the landing needs exactly one install box switch'
    return found[0]


def read_releases(folder=RELEASE_DIR):
    files = sorted(folder.glob('*.json'))
    assert sorted(p.name for p in folder.iterdir()) == [p.name for p in files], f'only release data files in {folder.name}/'
    out = {}
    for path in files:
        try:
            data = json.loads(path.read_text())
        except ValueError as error:
            raise AssertionError(f'{path.name}: not JSON: {error}') from None
        check_release_data(path.name, data)
        out[path.name] = data
    names = [d['name'] for d in out.values()]
    versions = [d['semver'] for d in out.values()]
    assert len(set(names)) == len(names) and len(set(versions)) == len(versions), 'each release once'
    return out


def semver(text):
    return tuple(map(int, text.split('.')))


def check_release_data(file, data):
    assert isinstance(data, dict), f'{file}: one release object'
    lines = 'areas' if 'areas' in data and 'bullets' not in data else 'bullets'
    fields = tuple(lines if k == 'bullets' else k for k in RELEASE_FIELDS)
    missing = [k for k in fields if k not in data or data[k] in (None, '', [])]
    assert not missing, f'{file}: missing {", ".join(missing)}'
    assert sorted(data) == sorted(fields), f'{file}: unexpected fields {sorted(set(data) - set(fields))}; an entry has bullets or areas, never both'
    text = [data[k] for k in fields if k != lines]
    assert all(isinstance(v, str) for v in text) and isinstance(data[lines], list), f'{file}: fields are text, {lines} a list'
    assert re.fullmatch(r'\d+\.\d+\.\d+|0\.\d\d|[1-9]\d*\.\d\d', data['name']) and file == f'{data["name"]}.json', \
        f'{file}: the public name is a semver like 0.1.1 and names the file'
    assert re.fullmatch(r'\d+\.\d+\.\d+', data['semver']) and semver(data['semver']) >= (0, 1, 0), f'{file}: semver from 0.1.0 on'
    assert re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])', data['date']), f'{file}: date as YYYY-MM-DD'
    assert len(data['headline']) <= RELEASE_HEADLINE_MAX and '\n' not in data['headline'], f'{file}: a one-line headline'
    names, limit = [], RELEASE_BULLET_MAX
    if lines == 'areas':
        low, high = RELEASE_AREAS
        assert low <= len(data['areas']) <= high, f'{file}: {len(data["areas"])} areas; a long entry groups its lines into {low} to {high} areas'
        for area in data['areas']:
            assert isinstance(area, dict) and sorted(area) == ['bullets', 'name'] and isinstance(area['name'], str) \
                and isinstance(area['bullets'], list) and area['bullets'], f'{file}: an area is a name and its lines'
            assert area['name'].strip() and len(area['name']) <= RELEASE_AREA_NAME_MAX and '\n' not in area['name'], \
                f'{file}: a one-line area name of {RELEASE_AREA_NAME_MAX} characters or fewer'
            names.append(area['name'])
        slugs = [re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') for name in names]
        assert all(slugs) and len(set(slugs)) == len(slugs), f'{file}: each area once, named in letters or digits'
        bullets, limit = [b for area in data['areas'] for b in area['bullets']], RELEASE_LINE_MAX
        assert len(bullets) <= RELEASE_LINES_MAX, f'{file}: {len(bullets)} lines; {RELEASE_LINES_MAX} or fewer'
    else:
        bullets = data['bullets']
        low, high = RELEASE_BULLETS
        assert low <= len(bullets) <= high, f'{file}: {len(bullets)} bullets; a short list of {low} to {high}, or areas for a long entry'
    for bullet in bullets:
        assert isinstance(bullet, str) and bullet.strip(), f'{file}: an empty bullet'
        assert len(bullet) <= limit, f'{file}: a bullet over {limit} characters: {bullet[:40]}...'
        assert '\n' not in bullet, f'{file}: one line per bullet'
    assert data['notes'] == f'https://github.com/openwizdev/OpenWiz/releases/tag/v{data["semver"]}', \
        f'{file}: the notes link is the release on GitHub, https://github.com/openwizdev/OpenWiz/releases/tag/v{data["semver"]}'
    check_public_names(escape(' '.join(text + names + bullets)))


def read_ship(path=RELEASE_SWITCH):
    try:
        data = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        raise AssertionError(f'release.json: not readable as JSON: {error}') from None
    held = data.get('changelog', {}) if isinstance(data, dict) else None
    assert isinstance(held, dict) and all(re.fullmatch(r'\d+\.\d+\.\d+', version) and state in ('on', 'off') for version, state in held.items()), \
        'release.json: changelog maps a semver to on or off'
    return held


class ReleaseOutline(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tags, self.entries, self.pre, self.at = [], [], None, None
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get('class') or '').split()
        self.tags.append((tag, attrs))
        if tag == 'article':
            self.entries.append({'name': '', 'small': '', 'after': '', 'date': None, 'headline': '', 'bullets': [], 'areas': [], 'links': []})
        elif tag == 'h3' and self.entries:
            self.entries[-1]['areas'].append({'name': '', 'bullets': []})
        elif tag == 'p' and 'pre' in classes:
            self.pre = {'text': '', 'links': []}
        if tag == 'time' and self.entries:
            self.entries[-1]['date'] = attrs.get('datetime')
        if tag == 'a':
            (self.pre or self.entries[-1])['links'].append(attrs.get('href'))
        if tag == 'li':
            self.lines().append('')
        self.at = 'small' if tag == 'small' else 'name' if tag == 'h2' else 'area' if tag == 'h3' else 'headline' if 'headline' in classes else 'li' if tag == 'li' else self.at

    def lines(self):
        entry = self.entries[-1]
        return entry['areas'][-1]['bullets'] if entry['areas'] else entry['bullets']

    def handle_endtag(self, tag):
        if tag in ('h2', 'h3', 'small', 'p', 'li'):
            self.at = 'after' if tag == 'small' else None

    def handle_data(self, data):
        if self.pre is not None:
            self.pre['text'] += data
        elif self.at == 'li':
            self.lines()[-1] += data
        elif self.at == 'area':
            self.entries[-1]['areas'][-1]['name'] += data
        elif self.at:
            self.entries[-1][self.at] += data


def check_releases(section, releases, live, ship=None):
    ship = read_ship() if ship is None else ship
    outline = ReleaseOutline(section)
    allowed = {'section': {'class', 'aria-label'}, 'article': {'class', 'aria-labelledby'}, 'h2': {'id'}, 'h3': {'id'}, 'small': {'class'},
               'time': {'datetime'}, 'p': {'class'}, 'ul': set(), 'li': set(), 'a': {'href', 'data-count'}}
    for tag, attrs in outline.tags:
        assert tag in allowed, f'unexpected element in the release entries: {tag}'
        assert set(attrs) <= allowed[tag], f'unexpected attribute in the release entries: {tag} {sorted(attrs)}'
        if tag == 'small':
            assert attrs.get('class', 'semver') == 'semver', 'the semver small is unlabelled or labelled semver'
    assert outline.tags[:1] == [('section', {'class': 'releases', 'aria-label': 'Releases'})], 'the entries sit in one Releases section'
    want = sorted((d for d in releases.values() if ship.get(d['semver']) != 'off'), key=lambda d: semver(d['semver']), reverse=True) if live else []
    assert len(outline.entries) == len(want), f'{len(outline.entries)} entries shown; the data, the install switch and release.json say {len(want)}'
    for got, data in zip(outline.entries, want):
        flat = lambda t: re.sub(r'\s+', ' ', t).strip()
        y, m, d = map(int, data['date'].split('-'))
        want_small = f'· {MONTHS[m - 1]} {d}, {y}' if data['name'] == data['semver'] else f'· {MONTHS[m - 1]} {d}, {y} ({data["semver"]})'
        assert (flat(got['name']), flat(got['small']), flat(got['after'])) == (data['name'], want_small, ''), \
            f'{data["name"]}: the entry is headed by its whole public name, then its date, nothing after it, newest first'
        assert got['date'] == data['date'], f'{data["name"]}: the entry\'s date'
        assert flat(got['headline']) == data['headline'], f'{data["name"]}: the entry\'s headline'
        assert [flat(b) for b in got['bullets']] == data.get('bullets', []), f'{data["name"]}: the entry\'s bullets'
        areas = [{'name': flat(area['name']), 'bullets': [flat(b) for b in area['bullets']]} for area in got['areas']]
        assert areas == data.get('areas', []), f'{data["name"]}: the entry\'s areas, each a heading and its lines'
        assert got['links'] == [data['notes']], f'{data["name"]}: one link, to the full notes on GitHub'
    assert outline.pre and outline.pre['links'] == [PRE_RELEASES], 'the entries end with one line linking the pre-releases on GitHub'
    if not want:
        assert not re.search(r'\d+\.\d+|\b(?:19|20)\d\d\b', Text(section).joined()), 'no release version shows before the install switch reads live'


def check_app(root, names, pages):
    page = Page((root / APP_PAGE).read_text())
    assert not page.books, 'a booking link outside the team page: the app'
    assert not page.x_links, 'one X link per page, the footer\'s: the app has one'
    assert not page.report_links, 'Report a problem link, the footer\'s: the app has one'
    assert not set(page.refs) & {f'/{name}' for name in HASHED}, 'the app uses an unfingerprinted style or script'
    styles = {f'/{names[name]}': name for name in APP_PART_STYLES}
    applied = [styles.get(ref, ref) for ref in page.stylesheets[2:]]
    assert page.stylesheets[:2] == [f'/{names[APP_STYLE]}', f'/{names[LOADER_STYLE]}'] and len(set(applied)) == len(applied) \
        and set(applied) <= set(APP_PART_STYLES) and APP_NEEDED & set(APP_PART_STYLES) <= set(applied), \
        'the app must apply exactly the fingerprinted ember.css and the Wiz loader, then each of its pages\' styles once (and a card\'s at most once)'
    parts = {f'/{names[name]}': name for name in APP_PARTS}
    shown = [parts[ref] for ref in page.scripts if ref in parts]
    assert len(set(shown)) == len(shown) and APP_NEEDED & set(APP_PARTS) <= set(shown), \
        'the app must load each of its pages\' scripts once (and a card\'s at most once)'
    assert [name for name in shown if name in APP_LEGACY_ORDER] == list(APP_LEGACY_ORDER), \
        'the app must load You, Specs, Spec and Agents in that order: it sets the v1 pages\' order and default route'
    ordered = (LOADER_SCRIPT, 'app/data.js', 'app/records.js', 'app/ui.js', *shown, 'app/palette.js', 'app/shell.js')
    assert page.scripts == [ref for name in ordered for ref in [f'/{v}' for v, (_, before) in APP_VENDOR.items() if before == name] + [f'/{names[name]}']], \
        'the app must load its fingerprinted scripts (and each pinned file before its user) in order'
    assert not page.inline_scripts, 'the app allows no inline script'
    for ref in page.refs:
        check_ref(root, root / APP_PAGE, ref, pages, page.favicons)
    assert '/app/manifest.webmanifest' in page.refs, 'the app must link its manifest'
    manifest = json.loads((root / 'app/manifest.webmanifest').read_text())
    assert manifest['start_url'] == manifest['scope'] == '/app/' and manifest['display'] == 'standalone', 'the app manifest must open /app/ standalone'
    for icon in manifest['icons']:
        assert icon['src'].lstrip('/') in STATIC, f'manifest icon is not a built file: {icon["src"]}'
    for name in (APP_STYLE,) + APP_PART_STYLES:
        style = (root / names[name]).read_text()
        assert not re.search(r'\b(animation|transition)\s*:', style), f'Ember allows no motion: {name}'
    headers = (root / '_headers').read_text()
    for path in ('/app/*',):
        rule = re.search(rf'^{re.escape(path)}\n((?:  .*\n?)*)', headers, re.M)
        lines = rule[1].splitlines() if rule else []
        assert '  ! Content-Security-Policy' in lines and f'  Content-Security-Policy: {APP_CSP}' in lines, f'_headers must detach and set the app CSP for {path}'
        assert '  ! Referrer-Policy' in lines and '  Referrer-Policy: no-referrer' in lines, f'_headers must detach and set no-referrer for {path}'


def check_art(name, data):
    assert name in ART_HASHES and sha256(data).hexdigest() == ART_HASHES[name], 'unreviewed art or recording'
    if name.endswith('.webp'):
        check_webp(data)
    elif name.endswith('.avif'):
        check_avif(data)
    elif name.endswith('.vtt'):
        assert data.startswith(b'WEBVTT') and data.decode('utf-8'), 'invalid WebVTT captions'
    else:
        assert data[4:8] == b'ftyp' and data[8:12] in (b'isom', b'mp42'), 'invalid MP4 header'
    assert not any(marker.encode() in data.lower() for marker in DENYLIST), f'private marker in {name}'


def check_privacy(path, data, registry=ROOT / font_chars.MARKET_REGISTRY):
    # PRIVACY: font binaries contain author metadata, so the fonts and legal attributions need review.
    # Every other tracked file must be UTF-8. Scan paths too; do not follow symlinks.
    font = path.removeprefix('dist/')
    if path.startswith('dist/') and font.endswith('.woff2'):
        font = re.sub(r'\.[0-9a-f]{10}\.woff2$', '.woff2', font)
    if font in FONT_HASHES:
        assert sha256(data).hexdigest() == FONT_HASHES[font], 'unreviewed font or licence'
    if path.endswith('.woff2'):
        assert font in FONT_HASHES, 'unreviewed binary font'
    if path.endswith(('.webp', '.avif', '.mp4', '.vtt')):
        check_art(font, data)
    if path.endswith(('.png', '.ico')):
        pinned = DOC_HASHES.get(path) or ICON_HASHES.get(font) or DRIVER_LOGOS.get(font, (None,))[0] or SHARE_IMAGE_PINS.get(font)
        assert pinned and sha256(data).hexdigest() == pinned, 'unreviewed picture'
        if (path.startswith(EVIDENCE) or font in SHARE_IMAGE_PINS) and path.endswith('.png'):
            check_png(data)
        assert not any(marker.encode() in data.lower() for marker in DENYLIST), f'private marker in {path}'
    if font in VECTORS:
        check_vector(data)
    if font in DRIVER_LOGOS:
        assert sha256(data).hexdigest() == DRIVER_LOGOS[font][0], f'a drivers logo changed bytes: {path}'
    binary = path.endswith(('.webp', '.avif', '.mp4', '.png', '.ico')) or (font in FONT_HASHES and font.endswith('.woff2'))
    text = path + '\n' + ('' if binary else data.decode('utf-8'))
    # PRIVACY: only BANNED_COPY skips third-party market listing text; DENYLIST below still reads every byte.
    copy = without_listing_copy(path, text, registry)
    assert not any(word in copy.lower() for word in BANNED_COPY), f'banned word in {path}'
    # PRIVACY: this file may name its denylist. The Ask snapshot may quote the GitHub App
    # guide's one public placeholder home directory. Every other home path still fails.
    if path == 'scripts/check.py':
        text = re.sub(r'DENYLIST = \([^)]*\)', '', text)
    if path.startswith('ask-docs/') or path in ('ask-index.json', 'dist/ask-index.json'):
        text = text.replace(ASK_DOC_HOME, '')
    assert not any(marker in text.lower() for marker in DENYLIST), f'private marker in {path}'


def showcase_fixture_matches(export, schema):
    if not isinstance(export, dict) or set(schema['required']) - export.keys():
        return False
    properties = schema['properties']
    if not schema['additionalProperties'] and export.keys() - properties.keys():
        return False
    if export['schema'] != properties['schema']['const']:
        return False
    read_at = export['read_at']
    timestamp = properties['read_at']
    if not isinstance(read_at, str) or len(read_at) > timestamp['maxLength']:
        return False
    if not re.search(timestamp['pattern'], read_at):
        return False
    try:
        datetime.fromisoformat(read_at)
    except ValueError:
        return False
    count_fields = properties.keys() - {'schema', 'read_at'}
    for name in export.keys() & count_fields:
        value = export[name]
        rule = properties[name]
        if value is None and 'null' in rule['type']:
            continue
        integer = type(value) is int or (isinstance(value, Decimal) and value == value.to_integral_value())
        if 'integer' not in rule['type'] or not integer or value < rule['minimum']:
            return False
    return True


def check_showcase_fixtures():
    schema = json.loads((ROOT / 'contracts/showcase.v1.schema.json').read_text(encoding='utf-8'))
    fixtures = ROOT / 'scripts/showcase-fixtures'
    for name in ('valid', 'all-null', 'extra-field', 'string-field', 'negative', 'bad-time'):
        export = json.loads((fixtures / f'{name}.json').read_text(encoding='utf-8'), parse_float=Decimal)
        expected = name in ('valid', 'all-null')
        matches = showcase_fixture_matches(export, schema)
        if matches != expected:
            outcome = 'accepted' if matches else 'rejected'
            required = 'accepted' if expected else 'rejected'
            raise AssertionError(f'showcase fixture {name}.json: {outcome} a fixture that must be {required}')
    print('PASS: showcase fixtures (2 accepted, 4 rejected)')


def main():
    check_showcase_fixtures()
    subprocess.run(['node', '--test', 'showcase/tests/render.test.mjs'], cwd=ROOT, check=True)
    subprocess.run(['node', '--test', 'tests/docs-build.test.mjs', 'tests/docs-source-fixtures/check.test.mjs'], cwd=ROOT, check=True)
    output = ROOT / 'dist'
    check_site(output, report_delivery=True)
    for name in RUNTIME - set(FINGERPRINTS.values()) - set(ALL_PAGES) - {ASK_INDEX, DEPLOY_COMMIT, SHOWCASE_PAGE} - DISCOVERY_FILES:
        source = APP_VENDOR[name][0] if name in APP_VENDOR else name
        assert (ROOT / source).read_bytes() == (output / name).read_bytes(), f'export differs: {name}'
    showcase = (ROOT / SHOWCASE_PAGE).read_text()
    for source, hashed in FINGERPRINTS.items():
        if source.startswith('showcase/'):
            showcase = showcase.replace(f'"/{source}"', f'"/{hashed}"')
    assert (output / SHOWCASE_PAGE).read_text() == showcase, f'export differs: {SHOWCASE_PAGE}'
    assert built_fingerprints(output) == FINGERPRINTS, 'build is stale: rebuild the site'
    for name, hashed in FINGERPRINTS.items():
        assert built_asset_bytes(name, FONT_FINGERPRINTS) == (output / hashed).read_bytes(), f'export differs: {name}'
    for name in (page for page in ALL_PAGES if page not in ANSWER_PAGES):
        built = re.sub(r'<!-- metadata:start -->[\s\S]*?<!-- metadata:end -->', '<template data-slot="page-metadata"></template>',
                       (output / name).read_text(), count=1)
        if name == 'index.html':
            built = split_reach(built)[0]
        if name == 'changelog/index.html':
            built = split_releases(built)[0]
        if name == MARKET_PAGE:
            built = split_market(built)[0]
        if name == COUNTERS_PAGE:
            built = split_counters(built)[0]
        if name in (GUIDE_PAGE, FAQ_PAGE):
            built = RELATED_QUESTIONS.sub(RELATED_SLOT, built, count=1)
        source = (ROOT / name).read_text()
        if name == 'index.html':
            source = landing_source(source)
        if name in SHARE_IMAGES:
            head, end, body = source.partition('</head>')
            source = SHARE_META.sub('', head) + end + body
        if name == DRIVERS_PAGE:
            check_drivers_export(built, source)
            continue
        assert fingerprinted_page(source, cta=name != APP_PAGE) == built, f'export differs: {name}'
    paths = subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=ROOT).decode().split('\0')
    for name in set(paths) - {''}:
        path = ROOT / name
        assert not path.is_symlink(), f'symlink requires review: {name}'
        check_privacy(name, path.read_bytes())
    for name in RUNTIME:
        check_privacy('dist/' + name, (output / name).read_bytes())
    print('PASS: pinned WebP and AVIF artwork and spec recording within budget; the launch video within its own budget')
    print('PASS: exact export, local links/fragments, CSS resources, fonts/licences, copy and privacy')
    print('PASS: page metadata, JSON-LD, sitemap, robots, crawler text and 404')
    print('GAP: the landing page has no automated browser test (layout, keyboard, accessibility, animation); the app has npm run test:app')
    print('LIMIT: external URL destinations are constrained; remote availability is not checked')


if __name__ == '__main__':
    if sys.argv[1:] == ['--discovery-only']:
        output = ROOT / 'dist'
        registry = discovery_registry()
        pages = {name: Page((output / name).read_text()) for name in registry}
        check_discovery(output, pages)
        for name, page in pages.items():
            check_page_delivery(output, name, indexable=registry[name]['indexable'], page=page, report=True)
    else:
        main()
