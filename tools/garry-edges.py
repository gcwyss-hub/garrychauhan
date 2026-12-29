# Tidies the edge of the cut-out photo: only leftovers of the background, nothing on Garry himself.
#  - a strip of the red car behind the shoulder: made see-through
#  - sky light stuck to the outer hair tips: those few edge pixels take the colour of the hair just inside
# uv run --with numpy --with scipy --with pillow python -I tools/garry-edges.py in.webp out.webp
import sys, numpy as np; from PIL import Image; import scipy.ndimage as nd
im = np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(np.float32).copy(); H, W = im.shape[:2]
rgb, a = im[..., :3], im[..., 3]; Y, X = np.mgrid[:H, :W]; out = nd.distance_transform_edt(a > 40)
# the top line of the jacket under that strip, traced by eye
line = np.interp(X[0], [190, 198, 206, 218, 230, 241, 255], [287, 284.2, 281.6, 279.2, 280, 285, 290.5]); over = np.clip(line[None, :] - Y, 0, 1) * ((X >= 190) & (X <= 255) & (Y > 240)); a2 = a * (1 - over); cut = over > .5
lum = rgb @ np.array([.3, .59, .11], np.float32); hair = (Y < 78) & (a > 0); pale = hair & (out < 9) & (lum > 78)
core = (Y < 90) & (out >= 9) & (lum < 85) & (a > 250); i = nd.distance_transform_edt(~core, return_distances=False, return_indices=True); inner = nd.gaussian_filter(rgb, (1.2, 1.2, 0))[i[0], i[1]]
k = np.clip((lum - 70) / 50, 0, 1) * np.clip((9 - out) / 4, 0, 1) * pale; k = nd.gaussian_filter(k, .5)[..., None]
new = rgb * (1 - k) + (inner * .75 + rgb * .16) * k
print('strip px', int(cut.sum()), 'hair px', int((k > .2).sum()))
Image.fromarray(np.dstack([new, a2]).clip(0, 255).astype(np.uint8)).save(sys.argv[2], quality=88, alpha_quality=95, method=6, exact=True)
