# Changelog

## 1.1.0

- É possível excluir hábitos próprios. A confirmação usa o modal do UPDAILY e a exclusão remove também os check-ins e os vínculos com metas.
- Metas de hábitos e check-ins aceitam vírgula ou ponto e até seis casas decimais. O progresso, o histórico e o calendário apresentam as quantidades em português do Brasil. Check-ins anteriores podem ser editados pelo histórico.
- O indicador do Meu Espaço agora exibe “Registros no diário nesta semana”.
- O UPDAILY ganhou um manifesto e três ícones derivados do favicon vetorial para instalação como web app.
- Metas numéricas aceitam até seis casas decimais no valor-alvo, no valor inicial opcional e no progresso. Os valores são apresentados em português do Brasil, e os check-ins podem ser editados pelo histórico.

### Atualização do banco

Em cada instalação que ainda usa colunas inteiras, importe `db/migrations/004_habit_decimals.sql` pelo phpMyAdmin após as migrações 001 a 003. A migração amplia a precisão de `habits.target_count` e `habit_completions.quantity` e usa InnoDB para os vínculos entre hábitos e metas. Os dados existentes são preservados.

Para as metas numéricas, importe `db/migrations/005_numeric_goal_decimals.sql` após a migração 004. Ela amplia a precisão dos valores das metas e dos check-ins, preservando os dados existentes.

### Teste em um iPhone

1. Abra no Safari o endereço do UPDAILY acessível pelo iPhone. Para um WampServer na rede local, use o endereço do computador com o subdiretório do projeto.
2. Abra o menu de compartilhamento e toque em **Adicionar à Tela de Início**.
3. Confira o nome **UPDAILY** e o ícone verde-azulado com o livro e a seta. Se aparecer **Abrir como App da Web**, ative essa opção.
4. Toque em **Adicionar** e abra o UPDAILY pelo novo ícone. Confira o nome, o ícone e a abertura em modo próprio.

[Guia do Safari no iPhone](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)
