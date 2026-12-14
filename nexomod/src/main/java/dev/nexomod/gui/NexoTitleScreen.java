package dev.nexomod.gui;

import java.util.Random;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;

/**
 * The Nexo main menu: background art, logo and six artwork buttons, nothing else. The button labels are part of the
 * button artwork. If anything goes wrong while drawing it, it turns itself off and shows the vanilla title screen, so a
 * bug here can never lock you out of the game.
 */
public final class NexoTitleScreen extends Screen {
	/** When true the vanilla title screen is shown even though the custom menu is on (until you join a world). */
	public static boolean passthrough;
	/** Set when drawing the menu failed, so it stays off for the rest of the session. */
	public static boolean disabled;
	/** Background animation (drift, parallax, embers); toggled by the "Nexo settings" button. */
	public static boolean animate = true;

	private static final Identifier BG = Identifier.fromNamespaceAndPath("nexomod", "textures/gui/menu/bg.png");
	private static final Identifier LOGO = Identifier.fromNamespaceAndPath("nexomod", "textures/gui/menu/logo.png");
	private static final Identifier BTN = Identifier.fromNamespaceAndPath("nexomod", "textures/gui/menu/buttons.png");

	private static final int BG_W = 1600, BG_H = 900;
	private static final int LOGO_W = 720, LOGO_H = 255;
	/** The button atlas has 6 buttons x 3 states (normal, hover, pressed); every cell is 408 x 67. */
	private static final int CELL_W = 408, CELL_H = 67, ATLAS_H = CELL_H * 18;
	private static final int BUTTONS = 6;

	private static final int EMBERS = 40;

	private int pressed = -1;
	private final long start = System.nanoTime();
	private long lastNs = System.nanoTime();
	private float smx, smy;
	private final float[] ex = new float[EMBERS], ey = new float[EMBERS], es = new float[EMBERS], ep = new float[EMBERS];
	private final int[] ez = new int[EMBERS];
	private final int[] bx = new int[BUTTONS], by = new int[BUTTONS];
	private int bw, bh;

	public NexoTitleScreen() {
		super(Component.literal("Nexo"));
		Random r = new Random(7);
		for (int i = 0; i < EMBERS; i++) {
			ex[i] = r.nextFloat();
			ey[i] = r.nextFloat();
			es[i] = 0.02f + r.nextFloat() * 0.05f; // screen heights per second
			ep[i] = r.nextFloat() * 6.28f;
			ez[i] = i % 4 == 0 ? 2 : 1;
		}
	}

	@Override
	public boolean shouldCloseOnEsc() {
		return false;
	}

	/** Lays everything out for the current window size, scaling down if the window is small. */
	private int[] layout() {
		float logoW = 200f, btnW = 160f;
		float logoH = logoW * LOGO_H / LOGO_W, btnH = btnW * CELL_H / CELL_W;
		float gapLogo = 6f, gap = 3f;
		float total = logoH + gapLogo + BUTTONS * btnH + (BUTTONS - 1) * gap;
		float f = Math.min(1f, (height - 16f) / total);
		bw = Math.round(btnW * f);
		bh = Math.round(btnH * f);
		int lw = Math.round(logoW * f), lh = Math.round(logoH * f);
		int gl = Math.round(gapLogo * f), g = Math.max(2, Math.round(gap * f));
		int totalPx = lh + gl + BUTTONS * bh + (BUTTONS - 1) * g;
		int top = Math.max(4, (height - totalPx) / 2);
		int x = (width - bw) / 2;
		int y = top + lh + gl;
		for (int i = 0; i < BUTTONS; i++) {
			bx[i] = x;
			by[i] = y + i * (bh + g);
		}
		return new int[] {(width - lw) / 2, top, lw, lh};
	}

	private int hit(double mx, double my) {
		for (int i = 0; i < BUTTONS; i++) {
			if (mx >= bx[i] && mx < bx[i] + bw && my >= by[i] && my < by[i] + bh) return i;
		}
		return -1;
	}

	private void activate(int i) {
		minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0f));
		switch (i) {
			case 0 -> minecraft.setScreen(new SelectWorldScreen(this));
			case 1 -> minecraft.setScreen(new JoinMultiplayerScreen(this));
			case 2 -> minecraft.setScreen(new OptionsScreen(this, minecraft.options));
			case 3 -> animate = !animate;
			case 4 -> {
				passthrough = true;
				minecraft.setScreen(new TitleScreen());
			}
			default -> minecraft.stop();
		}
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent e, boolean dbl) {
		if (e.button() == 0) {
			int i = hit(e.x(), e.y());
			if (i >= 0) {
				pressed = i;
				return true;
			}
		}
		return super.mouseClicked(e, dbl);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent e) {
		if (e.button() == 0 && pressed >= 0) {
			int i = pressed;
			pressed = -1;
			if (hit(e.x(), e.y()) == i) activate(i);
			return true;
		}
		return super.mouseReleased(e);
	}

	@Override
	public void renderBackground(GuiGraphics g, int mx, int my, float pt) {
		// drawn in render() instead, and no blur
	}

	@Override
	public void render(GuiGraphics g, int mx, int my, float pt) {
		try {
			super.render(g, mx, my, pt);
			long now = System.nanoTime();
			float dt = Math.min(0.1f, (now - lastNs) / 1e9f);
			lastNs = now;
			float t = (now - start) / 1e9f;
			boolean anim = animate;
			// mouse parallax, smoothed
			float tx = width > 0 ? mx / (float) width - 0.5f : 0f, ty = height > 0 ? my / (float) height - 0.5f : 0f;
			smx += (tx - smx) * Math.min(1f, dt * 2.5f);
			smy += (ty - smy) * Math.min(1f, dt * 2.5f);

			// background, scaled to cover the window (the extra part of the picture is cropped, never stretched).
			// When animated it is zoomed in a little so there is room to drift slowly and follow the mouse.
			float texAspect = BG_W / (float) BG_H, scrAspect = width / (float) height;
			float rw0, rh0;
			if (scrAspect > texAspect) {
				rw0 = BG_W;
				rh0 = BG_W / scrAspect;
			} else {
				rh0 = BG_H;
				rw0 = BG_H * scrAspect;
			}
			float z = anim ? 1.08f : 1f;
			float rwf = rw0 / z, rhf = rh0 / z;
			float slackX = BG_W - rwf, slackY = BG_H - rhf;
			float fx = 0.5f, fy = 0.5f;
			if (anim) {
				fx += 0.25f * (float) Math.sin(t * 0.10f) - 0.35f * smx;
				fy += 0.20f * (float) Math.sin(t * 0.07f + 1.3f) - 0.30f * smy;
			}
			float u = slackX * Math.max(0f, Math.min(1f, fx)), v = slackY * Math.max(0f, Math.min(1f, fy));
			g.blit(RenderPipelines.GUI_TEXTURED, BG, 0, 0, u, v, width, height, Math.round(rwf), Math.round(rhf), BG_W, BG_H);

			if (anim) {
				// floating embers: small red sparks that drift upward and fade in and out
				for (int i = 0; i < EMBERS; i++) {
					ey[i] -= es[i] * dt;
					if (ey[i] < -0.02f) {
						ey[i] = 1.02f;
						ex[i] = (ex[i] * 7.31f + 0.37f) % 1f;
					}
					float px = ex[i] * width + (float) Math.sin(t * 0.6f + ep[i]) * 8f - smx * 14f * ez[i];
					float py = ey[i] * height;
					float fade = Math.min(1f, Math.min(ey[i] * 3f, (1f - ey[i]) * 6f));
					if (fade <= 0f) continue;
					float tw = 0.5f + 0.5f * (float) Math.sin(t * 2.2f + ep[i] * 3f);
					int a = (int) ((70 + 140 * tw) * fade);
					int c = (a << 24) | (i % 3 == 0 ? 0xFF6A3A : 0xFF2A1A);
					int sx = Math.round(px), sy = Math.round(py);
					g.fill(sx, sy, sx + ez[i], sy + ez[i], c);
				}
			}

			int[] l = layout();
			g.blit(RenderPipelines.GUI_TEXTURED, LOGO, l[0], l[1], 0f, 0f, l[2], l[3], LOGO_W, LOGO_H, LOGO_W, LOGO_H);

			for (int i = 0; i < BUTTONS; i++) {
				boolean over = mx >= bx[i] && mx < bx[i] + bw && my >= by[i] && my < by[i] + bh;
				int state = pressed == i && over ? 2 : over ? 1 : 0;
				g.blit(RenderPipelines.GUI_TEXTURED, BTN, bx[i], by[i], 0f, (float) ((i * 3 + state) * CELL_H), bw, bh,
					CELL_W, CELL_H, CELL_W, ATLAS_H);
			}
		} catch (Throwable t) {
			System.err.println("[nexomod] custom main menu failed, switching to the vanilla one: " + t);
			passthrough = true;
			disabled = true;
			Minecraft.getInstance().setScreen(new TitleScreen());
		}
	}
}
