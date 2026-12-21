"""Run under xvfb-run with Tk and Pillow. Capture real X11 window pixels."""
from tkinter import Button, Tk
from PIL import ImageGrab

for scale in (1, 2):
    window = Tk()
    window.overrideredirect(True)
    window.geometry(f"{160*scale}x{64*scale}+0+0")
    Button(window, text="Save as SVG", font=("Helvetica", -15*scale),
           bg="#b3ead9", fg="#102535", borderwidth=3*scale).pack(
               fill="both", expand=True)
    window.update()
    ImageGrab.grab((0, 0, window.winfo_width(), window.winfo_height()),
                   xdisplay="").save(f"native-{scale}.png")
    window.destroy()
