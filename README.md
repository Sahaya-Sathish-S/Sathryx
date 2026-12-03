# SATHRYX — Learn • Create • Grow

A responsive, cinematic company website built with HTML, CSS, JavaScript and Python Flask.

## Features
- Official supplied SATHRYX logo in the navigation and footer, plus a matching favicon.
- Refined brand glow, animated logo hover, page scroll progress and polished interaction details.
- Separate hero video sources for desktop landscape and mobile portrait screens.
- Video background is used only in the hero section.
- Animated typewriter headline, scroll reveals, hover interactions and responsive navigation.
- Company introduction, services, capabilities, work/vision section and contact form.
- A Build · Brand · Grow section with business services, two supplied campaign posters and an advertisement video.
- A vivid galaxy-stage background in the Build · Brand · Grow services feature, with dark overlays to keep content readable.
- A supplied neon multimedia galaxy backdrop behind the Generative AI workshop gallery.
- Contact enquiries saved to a local SQLite database.
- Flask health endpoint at `/health`.

## Run locally

### 1. Extract the ZIP
Open the extracted `SATHRYX_Company_Website` folder in VS Code.

### 2. Create a virtual environment (recommended)
Windows PowerShell:
```powershell
py -m venv venv
.\venv\Scripts\Activate.ps1
```

macOS/Linux:
```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Install dependencies
```bash
pip install -r requirements.txt
```

### 4. Start the Flask app
```bash
python app.py
```

Open http://127.0.0.1:5000

## Important customizations before publishing
1. Replace `hello@sathryx.com` in `templates/index.html` with your official company email.
2. Update the service descriptions and company introduction to match your exact offerings.
3. Change `app.secret_key` in `app.py` to a long random secret before deployment.
4. Set `debug=False` in production and run Flask behind a production WSGI server such as Gunicorn (Linux hosting).
5. Add HTTPS and configure your hosting provider's persistent storage if you want to retain SQLite enquiries across deployments.

## Hero video behaviour
- `static/videos/hero-desktop.mp4` is displayed at widths above 700px.
- `static/videos/hero-mobile.mp4` is displayed at widths up to 700px.
- Both videos are muted, autoplay, loop and playsinline for browser compatibility.
- The video backgrounds are confined to the hero section.

## Services feature media
- The two supplied posters are in `static/images/sathryx-services-poster.jpeg` and `static/images/sathryx-digital-solutions.jpeg`.
- The supplied advertisement is in `static/videos/sathryx-business-ad.mp4` and plays on demand in the Build · Brand · Grow section.
- The workshop gallery and services background use `static/images/neon-multimedia-galaxy-stage.png`.
- The services section background is `static/images/neon-multimedia-galaxy-stage.png`; replace it and retain the CSS overlays if you later choose different artwork.
- Learning courses use the learning-lab and learner photos in `static/images`; the founder's learning journey includes the supplied award-ceremony and academic-result images.
- The learning enrollment page is at `/enroll`. The protected enquiry dashboard is at `/admin`; see [Google Sheets setup](GOOGLE_SHEETS_SETUP.md) to configure admin access and two-tab Google Sheets sync.
- School tuition is shown as an estimate of ₹100 per selected subject per month. College course prices are sample estimates configured in `app.py` and should be replaced with the confirmed fee schedule before publishing.
