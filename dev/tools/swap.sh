A=("Hawke" "ARGUS Assault" "VOLK Assault" "Sable" "OBS Operator"); S=("ARGUS Support" "VOLK Support" "Noor" "Doktor Ven" "Commander Vorne"); T=("VOLK Tank" "ARGUS Tank" "Kodiak" "Hammerhead")
{ for a in "${A[@]}"; do echo "ARGUS Support,VOLK Tank,$a"; done; for s in "${S[@]:1}"; do echo "$s,VOLK Tank,Hawke"; done; for t in "${T[@]:1}"; do echo "ARGUS Support,$t,Hawke"; done; } > comps
cat comps | xargs -d '\n' -P 2 -I{} sh -c 'node /home/claude/versk/dev/tools/botrun.js "{}" '$1' | tr "\n" " " | cut -c1-330; echo'
