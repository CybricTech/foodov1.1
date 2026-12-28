# Shared by the switch scripts. Asks for the two database addresses without
# showing or saving them, and refuses to run if they are the wrong way round.
KITCHYN_REF=hcyxbmfbyvgybriloffo
FOODO_REF=uhaefuadwklrtxndgjsv

ask_addresses() {
  echo "In each Supabase project: Connect > Session pooler, with your password filled in."
  if [ -z "${KITCHYN_DB_URL:-}" ]; then read -rsp "Kitchyn database address: " KITCHYN_DB_URL; echo; fi
  if [ -z "${FOODO_DB_URL:-}" ]; then read -rsp "Foodo database address: " FOODO_DB_URL; echo; fi
  if [ -z "${SWITCH_TEST:-}" ]; then
    case "$KITCHYN_DB_URL" in *"$KITCHYN_REF"*) ;; *) echo "The first address isn't Kitchyn's. Stopped."; exit 1 ;; esac
    case "$FOODO_DB_URL" in *"$FOODO_REF"*) ;; *) echo "The second address isn't Foodo's. Stopped."; exit 1 ;; esac
    case "$FOODO_DB_URL" in *"$KITCHYN_REF"*) echo "The second address is Kitchyn's. Stopped."; exit 1 ;; esac
  fi
  # Whatever happens, sessions on Kitchyn's database cannot write.
  export KITCHYN_DB_URL FOODO_DB_URL KITCHYN_REF FOODO_REF
}

in_postgres() { # runs a script (stdin) with the Postgres tools; customer data stays in memory
  docker run --rm -i --tmpfs /work:rw,size=1g ${SWITCH_NETWORK:+--network "$SWITCH_NETWORK"} \
    -e KITCHYN_DB_URL -e FOODO_DB_URL -e KITCHYN_REF -e FOODO_REF postgres:17-alpine sh -s
}
