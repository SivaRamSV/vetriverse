"""Adds a Projects section with the Vetriverse card to the website's index.html (once; safe to run again).
Usage: python3 add-project-card.py /path/to/site/index.html"""
import re, sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()
if 'id="projects"' in s:
    print("Projects section already there"); sys.exit(0)
section = '''
        <!-- Projects Section -->
        <section id="projects" class="section reveal-section">
            <div class="section-container">
                <span class="section-label">05 // PROJECTS</span>
                <h2 class="section-title">Things You Can Try</h2>
                <p class="section-subtitle">Things I've built, running live in your browser.</p>
                <article class="video-card">
                    <a href="projects/vetriverse/" class="video-thumb"><img src="projects/vetriverse/cover.jpg" width="1280" height="720" loading="lazy" alt="Vetriverse: a coastal village seen from above, with a river, paddy terraces and a wind farm"></a>
                    <div class="video-body">
                        <h3>Vetriverse</h3>
                        <p>A world I built to show the AI agents I make, at work in a real-feeling town. Walk into Annachi's shop, order at the counter or on WhatsApp, and watch Vetri, my order agent, read it, bill it and send it to be packed and delivered. Explore freely; sign in with Google to talk to the people.</p>
                        <div class="project-links"><a href="projects/vetriverse/" class="project-link primary-link"><span>Open Vetriverse</span></a></div>
                    </div>
                </article>
            </div>
        </section>
'''
anchor = "        <!-- Blog / Writing Section -->"
assert anchor in s, "can't find the Writing section"
# renumber the sections after it, then insert
for old, new in (("08 // ", "09 // "), ("07 // ", "08 // "), ("06 // ", "07 // "), ("05 // ", "06 // ")):
    s = s.replace(f'<span class="section-label">{old}', f'<span class="section-label">{new}')
s = s.replace(anchor, section.rstrip("\n") + "\n\n" + anchor, 1)
s = s.replace('<a href="#videos">Videos</a>', '<a href="#videos">Videos</a>\n                <a href="#projects">Projects</a>')
open(p, "w", encoding="utf-8").write(s)
print("Added the Projects section")
