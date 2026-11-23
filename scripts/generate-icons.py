import os
import subprocess
from PIL import Image

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
ASSETS_DIR = os.path.join(PROJECT_DIR, 'assets')
CHROME_PATH = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

def create_svg(width, height, is_foreground=False, is_background=False, is_monochrome=False, has_bg=True, scale=1.0):
    # Viewbox is 1000 x 1000
    # Coordinates of logo centered at (500, 520)
    
    if is_background:
        return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 1000 1000">
  <defs>
    <radialGradient id="bgGrad" cx="50%" cy="45%" r="70%">
      <stop offset="0%" stop-color="#2E2675" />
      <stop offset="60%" stop-color="#1E1B4B" />
      <stop offset="100%" stop-color="#151336" />
    </radialGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#bgGrad)" />
</svg>'''

    stroke_grad = 'url(#logoGrad)'
    fill_grad = 'url(#logoGrad)'
    glow_filter = 'filter="url(#glow)"'

    if is_monochrome:
        stroke_grad = '#FFFFFF'
        fill_grad = '#FFFFFF'
        glow_filter = ''

    bg_rect = ''
    if has_bg:
        bg_rect = '''
  <rect width="1000" height="1000" fill="url(#bgGrad)" />
  <!-- Subtle ambient halo plate -->
  <circle cx="500" cy="510" r="320" fill="url(#haloGrad)" />
'''

    # Scale transform centered at (500, 510)
    transform = f'transform="translate({500 * (1 - scale)}, {510 * (1 - scale)}) scale({scale})"' if scale != 1.0 else ''

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 1000 1000">
  <defs>
    <linearGradient id="logoGrad" x1="15%" y1="15%" x2="85%" y2="85%">
      <stop offset="0%" stop-color="#F43F5E" />
      <stop offset="45%" stop-color="#A855F7" />
      <stop offset="100%" stop-color="#6366F1" />
    </linearGradient>
    
    <radialGradient id="haloGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#6366F1" stop-opacity="0.18" />
      <stop offset="60%" stop-color="#F43F5E" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#1E1B4B" stop-opacity="0" />
    </radialGradient>

    <radialGradient id="bgGrad" cx="50%" cy="45%" r="70%">
      <stop offset="0%" stop-color="#2E2675" />
      <stop offset="60%" stop-color="#1E1B4B" />
      <stop offset="100%" stop-color="#151336" />
    </radialGradient>

    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="0" stdDeviation="16" flood-color="#6366F1" flood-opacity="0.65" />
      <feDropShadow dx="0" dy="0" stdDeviation="10" flood-color="#F43F5E" flood-opacity="0.55" />
    </filter>
  </defs>

  {bg_rect}

  <g {transform} {glow_filter}>
    <!-- Top Wallet Card Slot / Arch -->
    <path
      d="M365 375 V325 C365 285 395 255 435 255 H565 C605 255 635 285 635 325 V375"
      fill="none"
      stroke="{stroke_grad}"
      stroke-width="32"
      stroke-linecap="round"
    />

    <!-- Main Outer Wallet Body -->
    <rect
      x="220"
      y="375"
      width="540"
      height="380"
      rx="90"
      fill="none"
      stroke="{stroke_grad}"
      stroke-width="38"
      stroke-linecap="round"
      stroke-linejoin="round"
    />

    <!-- Right Side Clasp Pocket -->
    <path
      d="M650 490 H730 C755 490 775 510 775 535 V595 C775 620 755 640 730 640 H650"
      fill="none"
      stroke="{stroke_grad}"
      stroke-width="32"
      stroke-linecap="round"
      stroke-linejoin="round"
    />

    <!-- Clasp Center Dot Pin -->
    <circle
      cx="715"
      cy="565"
      r="22"
      fill="{fill_grad}"
    />

    <!-- Interior Clock / Timer Face ("Wait") -->
    <circle
      cx="430"
      cy="565"
      r="105"
      fill="none"
      stroke="{stroke_grad}"
      stroke-width="32"
    />

    <!-- Clock Hands (Pointing at 10:10) -->
    <path
      d="M430 515 V565 L465 585"
      fill="none"
      stroke="{stroke_grad}"
      stroke-width="26"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </g>
</svg>'''

def render_svg_to_png(svg_content, out_png_path, width, height, transparent=False):
    temp_html = os.path.join(SCRIPT_DIR, '_temp_render.html')
    temp_screenshot = os.path.join(SCRIPT_DIR, '_temp_shot.png')

    bg_style = 'transparent' if transparent else '#1E1B4B'
    html = f'''<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{
    width: {width}px;
    height: {height}px;
    background: {bg_style};
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }}
  svg {{
    width: {width}px;
    height: {height}px;
  }}
</style>
</head>
<body>
{svg_content}
</body>
</html>'''

    with open(temp_html, 'w', encoding='utf-8') as f:
        f.write(html)

    cmd = [
        CHROME_PATH,
        '--headless=new',
        f'--screenshot={temp_screenshot}',
        f'--window-size={width},{height}',
        '--hide-scrollbars',
        '--default-background-color=00000000' if transparent else '--default-background-color=FF1E1B4B',
        f'file:///{temp_html.replace(os.sep, "/")}'
    ]

    subprocess.run(cmd, check=True, capture_output=True)

    if os.path.exists(temp_screenshot):
        im = Image.open(temp_screenshot)
        if im.size != (width, height):
            im = im.resize((width, height), Image.Resampling.LANCZOS)
        im.save(out_png_path, 'PNG', optimize=True)
        os.remove(temp_screenshot)
        print(f"Generated: {os.path.basename(out_png_path)} ({width}x{height})")
    else:
        raise RuntimeError(f"Failed to generate {out_png_path}")

    if os.path.exists(temp_html):
        os.remove(temp_html)

def main():
    os.makedirs(ASSETS_DIR, exist_ok=True)

    # 1. Main App Icon: 1024x1024 with Deep Indigo background
    icon_svg = create_svg(1024, 1024, has_bg=True, scale=0.88)
    render_svg_to_png(icon_svg, os.path.join(ASSETS_DIR, 'icon.png'), 1024, 1024, transparent=False)

    # 2. Android Adaptive Icon Foreground: 512x512 transparent, scaled within safe zone (0.62)
    fg_svg = create_svg(512, 512, has_bg=False, scale=0.62)
    render_svg_to_png(fg_svg, os.path.join(ASSETS_DIR, 'android-icon-foreground.png'), 512, 512, transparent=True)

    # 3. Android Adaptive Icon Background: 512x512 Deep Indigo with radial gradient
    bg_svg = create_svg(512, 512, is_background=True)
    render_svg_to_png(bg_svg, os.path.join(ASSETS_DIR, 'android-icon-background.png'), 512, 512, transparent=False)

    # 4. Android Themed / Monochrome Icon: 432x432 transparent, pure white
    mono_svg = create_svg(432, 432, is_monochrome=True, has_bg=False, scale=0.62)
    render_svg_to_png(mono_svg, os.path.join(ASSETS_DIR, 'android-icon-monochrome.png'), 432, 432, transparent=True)

    # 5. Splash Icon: 1024x1024 transparent, scaled 0.85
    splash_svg = create_svg(1024, 1024, has_bg=False, scale=0.85)
    render_svg_to_png(splash_svg, os.path.join(ASSETS_DIR, 'splash-icon.png'), 1024, 1024, transparent=True)

    # 6. Favicon: 48x48 rounded icon with background
    fav_im = Image.open(os.path.join(ASSETS_DIR, 'icon.png'))
    fav_im = fav_im.resize((48, 48), Image.Resampling.LANCZOS)
    fav_im.save(os.path.join(ASSETS_DIR, 'favicon.png'), 'PNG', optimize=True)
    print("Generated: favicon.png (48x48)")

    print("\nAll assets successfully generated!")

if __name__ == '__main__':
    main()
