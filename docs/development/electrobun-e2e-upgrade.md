# Checklist E2E de upgrade real (Fase 5 do plan2.md)

Estes testes exigem VMs limpas (Ubuntu 24.04 Wayland, Fedora Wayland e Windows
10/11) e os pacotes oficiais assinados da v0.8.15; não são executáveis no
ambiente Linux sem VMs/credenciais de assinatura usado no desenvolvimento.

## Linux (Electron v0.8.15 → Electrobun)
1. Instalar o `.deb`/`.rpm` oficial v0.8.15, criar vault/notas/imagem/PDF, mudar
   tema e idioma (grava em `localStorage`), fechar.
2. Subir um staging HTTPS com `native-latest.json` assinado apontando para o
   `.deb`/`.rpm` Electrobun `v0.9.0-rc.1`.
3. Clicar em Atualizar no Electron v0.8.15, confirmar Polkit → apt/dnf instalam
   sobre `omega-notes` → `app.relaunch()` executa `/opt/Ômega Notes/omega-notes`
   → wrapper abre `/opt/omega-notes/bin/launcher` do Electrobun.
4. Confirmar notas intactas, tema/idioma migrados via LevelDB legado
   (`migrated-storage-v1.json` criado) e segundo ciclo `rc.1 → rc.2` pelo
   updater unificado.

## Windows (Tauri v0.8.15 → Electrobun)
1. Instalar o `.exe` Tauri v0.8.15, criar dados/preferências no WebView2.
2. Executar `Omega.Notes_0.9.0_x64-setup.exe /P /R` com o app Tauri aberto.
3. Confirmar modo passivo sem wizard, espera/encerramento dos processos, sem
   duplicar `Aplicativos Instalados`, atalhos atualizados, relaunch automático
   do Electrobun, notas intactas e `localStorage` migrado do WebView2.
4. Repetir segundo ciclo `rc.1 → rc.2` pelo `updater_install` do backend Blood
   (`OMEGA_WINDOWS_UPDATER=1`).

Status atual: **bloqueado por inexistência de VMs Windows/credenciais de
assinatura neste ambiente**; coberto estaticamente por testes de contrato e
pelos jobs de CI `blood-windows` e `desktop-electrobun`.
