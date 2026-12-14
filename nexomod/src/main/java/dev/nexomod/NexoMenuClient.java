package dev.nexomod;

import dev.nexomod.gui.NexoTitleScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;

/** Replaces the vanilla title screen with the Nexo menu. Hold Shift while the game starts to see the vanilla one. */
public final class NexoMenuClient implements ClientModInitializer {
	@Override
	public void onInitializeClient() {
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			if (mc.level != null) {
				NexoTitleScreen.passthrough = false; // back to the custom menu next time you leave a world
				return;
			}
			if (mc.screen instanceof TitleScreen && !NexoTitleScreen.passthrough && !NexoTitleScreen.disabled
				&& !mc.options.keyShift.isDown()) {
				mc.setScreen(new NexoTitleScreen());
			}
		});
	}
}
