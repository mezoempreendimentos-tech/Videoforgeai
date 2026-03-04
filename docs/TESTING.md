# VideoForge AI — Guia de Testes Manuais

## Cenários de Teste

---

## Cenário 1: Criar projeto via exemplo e simular workflow automático

### Objetivo
Testar o fluxo completo de criação de projeto a partir de um exemplo pré-definido,
executar em modo automático e verificar o log de execução.

### Passos

1. **Abra** `index.html` no navegador
2. Na seção **"Começar com exemplo"**, clique em "🧒 Conto infantil mágico"
3. **Verifique**: foi redirecionado para a tela de criação com campos preenchidos
4. **Verifique**: a seleção de público "Crianças" está ativa e o fundo do form mudou de cor
5. **Verifique**: o preview de estilo artístico aparece com "Estilos artísticos disponíveis"
6. **Clique** em "2min" na seleção de duração
7. **Verifique**: o texto "15 cenas (~8s cada)" aparece abaixo
8. **Clique** em "9:16" no formato de vídeo
9. **Verifique**: o botão "9:16" fica destacado com borda colorida
10. **Verifique**: a estimativa de custo total atualiza na seção de APIs
11. Em um dos cards de API, clique em **"Trocar API"**
12. **Verifique**: o modal abre mostrando apenas APIs compatíveis com aquela tarefa
13. **Selecione** uma API diferente
14. **Verifique**: o card atualiza com um efeito de pulso e a nova API aparece
15. Clique em **"🤖 Gerar 100% Automático"**
16. **Verifique**: redirecionado para a view de Workflow
17. **Observe** o log de execução em tempo real (eventos aparecem com timestamps)
18. **Observe** o pipeline visual — etapas mudam de cor conforme são executadas
19. Aguarde a conclusão (≈30-60 segundos em simulação)
20. **Verifique**: banner verde "Vídeo gerado com sucesso! 🎉" aparece
21. **Clique** nos botões de download e verifique que o toast aparece

### Resultado esperado
- Pipeline concluído com todos os steps em verde ✓
- Log exibe todas as 7 etapas e seus outputs
- Banner de conclusão com 3 botões de download

---

## Cenário 2: Criar projeto com revisão manual e aprovação

### Objetivo
Testar o fluxo de criação com modo de revisão ativo, incluindo aprovação,
revisão com instruções e uso da opção "Pular".

### Passos

1. Na home, clique em **"+ Novo Projeto"**
2. Preencha o prompt: *"Um astronauta perdido no espaço profundo encontra uma mensagem de rádio de uma civilização extinta"*
3. Selecione **"Adultos"** como público-alvo
4. Selecione duração **60s**, formato **16:9**
5. Ative todas as opções: Animação + Narração + Música
6. Clique em **"👤 Gerar com Revisão"**
7. **Verifique**: uma mensagem de toast aparece "Iniciando com revisão manual..."
8. Aguarde a Etapa 1 (Processamento) concluir
9. **Verifique**: o modal de aprovação abre automaticamente
10. **Leia** o preview do prompt expandido no modal
11. Clique em **"✓ Aprovado"**
12. **Verifique**: a etapa 1 fica verde e a etapa 2 começa
13. Aguarde a Etapa 2 (Storyboard) concluir
14. **Verifique**: modal abre com preview das cenas do storyboard
15. Clique em **"✎ Revisar"**
16. **Verifique**: área de texto aparece abaixo dos botões
17. Digite: *"Adicionar mais tensão emocional na cena 3"*
18. Clique em **"Regenerar com instruções"**
19. **Verifique**: o modal fecha, a etapa reinicia com "Revisão solicitada"
20. Quando o novo storyboard aparecer, clique em **"⟶ Pular"** (para testar)
21. **Verifique**: etapa marcada como "Pulado" no pipeline e continua para a próxima
22. Na etapa de Imagens, clique em **"↺ Outra API"**
23. **Verifique**: modal de seleção de API abre com alternativas de imagem
24. Selecione "Stable Diffusion XL" e verifique a mudança no pipeline
25. Continue aprovando até a conclusão

### Resultado esperado
- Cada etapa pausa para aprovação corretamente
- A revisão regenera a etapa
- "Pular" marca como skipped e avança
- "Outra API" troca a API e re-executa

---

## Cenário 3: Verificar responsividade mobile

### Objetivo
Testar a interface em viewport de 375px (iPhone SE).

### Passos

1. Abra DevTools → modo responsivo → defina largura para **375px**
2. **Verifique**: o header mostra apenas logo + botão hamburger
3. **Verifique**: bottom nav dock aparece com 4 ícones
4. Clique no ícone hamburger (☰)
5. **Verifique**: sidebar desliza da esquerda com overlay escuro
6. Clique em "Novo Projeto" no menu lateral
7. **Verifique**: sidebar fecha e view muda
8. **Verifique**: os 3 cards de público-alvo são empilhados verticalmente
9. **Verifique**: botões de duração e formato fazem wrap corretamente
10. **Verifique**: os cards de API têm layout vertical legível
11. Scrolhe a página até o final
12. **Verifique**: não há elementos cortados ou sobreposição com o dock
13. **Verifique**: o scroll é suave sem glitches
14. **Verifique**: fonte mínima não é menor que 16px nos campos de texto
15. Teste os botões CTA — todos devem ter altura mínima de 44px

### Resultado esperado
- Layout single-column sem overflow horizontal
- Todos os elementos touch-friendly (mínimo 44px)
- Scroll suave
- Fundo coberto pelo dock ao final das páginas

---

## Cenário 4: Visualizar projeto existente e retomar

### Objetivo
Testar a visualização de detalhes de projeto e retomada de um projeto em andamento.

### Passos

1. Na home, localize o card **"Neon Uprising"** (status: Em andamento)
2. Clique no card
3. **Verifique**: redirecionado para view de detalhes
4. **Verifique**: tabela de configurações mostra audiência, duração, formato
5. **Verifique**: tabela de APIs mostra todas as APIs utilizadas com ícones
6. **Verifique**: estatísticas mostram tokens usados e custo estimado
7. Clique em **"▶ Continuar"**
8. **Verifique**: redireciona para view de Workflow com título "Neon Uprising"
9. **Observe** o workflow iniciando a partir do estado salvo

### Resultado esperado
- Detalhes completos visíveis
- Botão "Continuar" retoma o projeto no workflow

---

## Cenário 5: Seleção de APIs com filtro de compatibilidade

### Objetivo
Verificar que o sistema Type Guard bloqueia APIs incompatíveis.

### Passos

1. Vá para **"Novo Projeto"**
2. Encontre o card da Etapa 3 (Geração de Imagens)
3. Clique em **"Trocar API"**
4. **Verifique**: no modal, apenas aparecem APIs do tipo 'image' (Imagen 3, DALL-E 3, SDXL, Flux)
5. **Verifique**: ElevenLabs NÃO aparece na lista
6. **Verifique**: Gemini, Claude, Runway NÃO aparecem na lista
7. Feche o modal (clique fora ou no X)
8. Encontre o card da Etapa 5 (Narração)
9. Clique em **"Trocar API"**
10. **Verifique**: apenas APIs do tipo 'tts' aparecem (ElevenLabs, Google TTS, OpenAI TTS)
11. **Verifique**: DALL-E 3, Imagen 3 NÃO aparecem
12. **Verifique**: o rodapé do modal mostra "Tipos compatíveis: tts"

### Resultado esperado
- Type guards funcionam corretamente em todas as etapas
- ElevenLabs nunca aparece como opção para imagens
- DALL-E nunca aparece como opção para áudio

---

## Cenário 6: Dark/Light mode e persistência

### Objetivo
Testar a troca de tema e a persistência de configurações no localStorage.

### Passos

1. Vá para **"APIs & Config"**
2. Localize **"Preferências Padrão"**
3. Ative o toggle **"Tema escuro"** (desligar vai para light)
4. **Verifique**: a interface muda imediatamente para fundo claro
5. **Verifique**: todos os textos permanecem legíveis
6. **Verifique**: botões e bordas ainda visíveis
7. Recarregue a página (F5)
8. **Verifique**: o tema light persiste após o reload
9. Ative o toggle de volta para dark mode
10. Selecione "Crianças" na tela de Novo Projeto
11. Recarregue a página e navegue para Novo Projeto
12. **Verifique**: o público-alvo "Crianças" ainda está selecionado

### Resultado esperado
- Tema persiste entre reloads
- Público-alvo persiste entre navegações
- Transição de tema é instantânea e sem flash

---

## Checklist Rápido (Smoke Test)

Execute este checklist rápido para verificação básica:

- [ ] Home carrega com projetos mockados visíveis
- [ ] Stats bar mostra 4 números
- [ ] API status bar mostra pills coloridas
- [ ] Example prompts são clicáveis e preenchem o formulário
- [ ] Navegação entre todas as 5 views funciona
- [ ] Modal de aprovação abre e fecha corretamente
- [ ] Toast de notificação aparece e desaparece
- [ ] Bottom dock navega corretamente (mobile)
- [ ] Nenhum erro no console JavaScript
- [ ] `localStorage.getItem('vf-audience')` retorna valor após seleção
- [ ] `localStorage.getItem('vf-api-selections')` retorna JSON após trocar API

