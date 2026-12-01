import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";

import { useApp } from "@/state/AppContext";
import { usePalette } from "@/theme/styles";

export default function AppTabs() {
  const { currentUser } = useApp();
  const colors = usePalette();
  const selectedIconColor = Platform.OS === "android" ? colors.onPrimary : colors.primary;

  return (
    <NativeTabs
      backgroundColor={colors.surface}
      shadowColor={colors.border}
      indicatorColor={colors.primary}
      rippleColor={colors.primaryLight}
      iconColor={{ default: colors.textMuted, selected: selectedIconColor }}
      labelStyle={{ default: { color: colors.textMuted }, selected: { color: colors.primary } }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Beranda</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require("@/assets/images/tabIcons/home.png")}
          renderingMode="template"
          selectedColor={selectedIconColor}
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="attendance-history"
        hidden={currentUser?.role !== "student"}
      >
        <NativeTabs.Trigger.Label>Riwayat</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="history" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="quick-scan"
        hidden={currentUser?.role !== "student"}
      >
        <NativeTabs.Trigger.Label>Pindai QR</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="qrcode.viewfinder" md="qr_code_scanner" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="new-session"
        hidden={currentUser?.role !== "assistant"}
      >
        <NativeTabs.Trigger.Label>Tambah Sesi</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="plus" md="add" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="payments"
        hidden={currentUser?.role !== "student"}
      >
        <NativeTabs.Trigger.Label>Pembayaran</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="creditcard" md="payments" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="coordinator-classes"
        hidden={currentUser?.role !== "coordinator"}
      >
        <NativeTabs.Trigger.Label>Kelas</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="book" md="school" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="coordinator-assistants"
        hidden={currentUser?.role !== "coordinator"}
      >
        <NativeTabs.Trigger.Label>Asisten</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.2" md="group" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="coordinator-laboratories"
        hidden={currentUser?.role === "student"}
      >
        <NativeTabs.Trigger.Label>Ruang Lab</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="building.2" md="meeting_room" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>Profil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" selectedColor={selectedIconColor} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
