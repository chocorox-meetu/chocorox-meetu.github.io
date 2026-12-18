# Chocorox — website

Website for **Chocorox**, the eggless home bakery of Meetu Ramrakhiani in Ghatkopar West, Mumbai.
Made for the IIMBx *Website Development* final project, with Meetu's permission.

Live site: https://chocorox-meetu.github.io

## The page, chapter by chapter
1. **Loading** – the lime smiley from her logo draws itself.
2. **Hero** – her real logo as glossy 3D letters (three.js). Scrolling dips them in chocolate, chocolate floods the screen, and ~2,400 3D crumbs fly in to spell her tagline, *Good things come in crumbs.*
3. **Story** – the eggless promise lights up word by word, plus the numbers (since 2015, 5.0 on Google, FSSAI). Behind it is a live pool of melted chocolate (a real fluid simulation running on the graphics card) that you stir with your mouse or finger.
4. **Out of the oven** – a flight down a tunnel of 72 of her photos, one stop per category (10 stops). Hover ripples a photo; tapping opens that category with "Ask about this".
5. **Meet Meetu** – her portrait appears as chocolate melts off it.
6. **Reviews** – 28 real Google reviews flowing in rows that speed up with scrolling and can be dragged.
7. **How ordering works** – her smiley builds itself: step 1 draws one eye, step 2 the other, step 3 the smile.
8. **Design your cake** – build a cake in 3D and spin it: one to three tiers, six sponges (you see the layers through a cut slice), seven frostings, four chocolate drips, sprinkles that rain down and settle, berries, flowers, macarons, chocolate shards, gold leaf and a message plaque that the cake turns to show you. "Send this design to Meetu" opens WhatsApp with the whole design written out, "Save a picture" makes a picture card of the cake (shared from the phone's share sheet, or downloaded on a computer), and "Add it to my order form" puts it into the form. It's a starting point for the conversation; Meetu designs the real cake with the customer.
9. **Order** – a short three-step form (what and when, make it yours, getting it to you) that turns into a ready-to-send WhatsApp message, with a live preview building beside it and a burst of crumbs on send. Without JavaScript it shows as one ordinary form.
10. **Cake care** – her care card slides out of a striped box sleeve, like her real packaging.
11. **Footer** – address, hours, contacts and FSSAI number, a live Google Map of her location that expands to full screen, and directions.

**The crumb world:** one layer of about 900 crumbs (`world.js`) travels with you through the whole page. After the hero's tagline scatters they drift over the story, swirl into the photo tunnel, orbit Meetu's portrait, stream behind the reviews, trace her smiley, ring the cake you design like a planet, circle the Send button, outline the care box and settle in a pile at the bottom. They spring from shape to shape as you scroll, trail behind fast scrolling, and part around your cursor.

Between chapters, the colour of each chapter pours into the next as liquid that drips further as you scroll and wobbles with your scroll speed (`seams.js`). Headings rise line by line out of masks and then dip in chocolate, paragraphs slide up word by word, and the nav shows which chapter you're in.

Extras: the chocolate on the 3D letters rises toward your cursor and a soft light follows it; far photos in the tunnel go soft like a camera lens; buttons are magnetic; the nav tucks away while you scroll down; chapter jumps use a chocolate curtain; on Android phones the logo tilts with the phone. Optional sound design (off by default, toggle in the nav): every sound is generated in the browser with the Web Audio API, no audio files.

Smoothness: every scene runs on one shared heartbeat (`loop.js`), in the same frame and right after smooth scrolling updates, so nothing lags behind the page. 3D resolution adapts to the device to hold a steady frame rate, photos are decoded off the main thread and uploaded one per frame, and phones keep their native scrolling. Heavy scenes only start when you scroll near them and pause when off screen. Works without 3D (flat logo, chocolate wave, photo strips; the cake designer and chocolate pool are simply left out), respects "reduced motion" (keeps only scroll-driven effects), and is responsive from 320px phones up.

## Files
- `index.html` – the page
- `assets/css/main.css` – all styles
- `assets/js/main.js` – page behaviour: smooth scroll, chapter transitions, menu, drawer, reviews, WhatsApp form, cursor
- `assets/js/hero.js` – 3D hero (logo, chocolate dip shader, crumbs, tagline)
- `assets/js/journey.js` – the 3D photo tunnel
- `assets/js/fluid.js` – the chocolate fluid simulation behind the story (WebGL2)
- `assets/js/loop.js` – the shared frame loop and adaptive resolution
- `assets/js/world.js` – the crumb world that runs through the whole page
- `assets/js/seams.js` – the liquid seams between chapters
- `assets/js/cake.js` – the 3D cake designer (every part of the cake is generated in code)
- `assets/js/data.js` – photo list and the reviews
- `assets/js/sound.js` – the generated sound effects
- `assets/data/logo.json` – logo outlines for the 3D letters (made by `tools/logo3d.py`)
- `assets/img/` – her logo, portrait and photos (`cakes/`, from her Instagram, all given the same colour grade so they read as one set)

## Libraries (in `assets/js/vendor/`, no CDN needed)
three.js r160 (MIT), GSAP 3.13 + ScrollTrigger (free GSAP licence), Lenis 1.1 (MIT), Poppins font (SIL OFL) – licences in `licenses/`.

Must be served over http(s) (GitHub Pages is fine); opening the file straight from disk won't load the 3D parts.

## Phones

Every phone gets the same experience: on iPhone and Android your finger moves the 3D logo the way the mouse does on a computer, and it sways gently on its own when you're not touching it. Hover effects only run where there is a mouse, so nothing sticks after a tap. The crumb layer keeps a fixed height so the browser toolbar appearing or hiding never resizes it, and the chocolate fluid picks whichever graphics format the phone supports (with a moving-chocolate fallback if it can't run at all).
