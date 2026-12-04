# AP Physics C: Mechanics Helper

Build a browser widget where students recreate a mechanics problem from reusable parts, inspect static diagrams, and work through the physics. The setup generates a scene, free-body diagrams, and an equation bank. Students choose when to reveal calculated results, ask for a hint, or scroll through a worked solution. The College Board course framework connects visual representations, symbolic derivations, and numerical calculations with units. [AP Physics C: Mechanics Course and Exam Description](https://apcentral.collegeboard.org/media/pdf/ap-physics-c-mechanics-course-and-exam-description.pdf?course=ap-physics-c-mechanics&lang=en#page=17)

## Build a setup

1. **Place the parts.** Add bodies, surfaces, and applied forces to a 2D canvas. An optional **Block on a ramp** starter places the same editable parts. When the student selects a part, show a short list of controls beside the diagram.
2. **Enter what the problem gives you.** For a ramp, set the surface angle and friction model. Select the block to set its mass and initial velocity. Use labeled units and keep assumptions, including the value of gravity, visible. Leave missing values blank and let them stay symbolic where possible. Connections such as **On surface** or **Attached to spring** are explicit and visible on the diagram.
3. **Choose what to find.** Use **Find…** to select a body or system, then a quantity such as speed, elapsed time, or normal force. Where the question refers to a specific moment, select or add an event such as **After traveling 4.0 m** or **First contact with spring**.
4. **Inspect the diagrams.** Keep the givens, targets, and free-body diagram alongside the editable scene. **Edit setup** returns to the same controls and preserves the student's scratchpad. If a change affects a previous answer, clear its check result and redraw the affected diagrams.

Start with bodies, surfaces, applied forces, and event markers. Add fixed anchors and springs next, then ropes, pulleys, and pivots. Each added part gets its own editable properties and connection rules, so it can be used in several kinds of problem.

## How it works in the browser

Serve the widget as a static web app. The editor, diagrams, and answer checks run on the student's device, without a student account, API key, or paid inference service.

The editor stores parts, connections, givens, and events in a shared model. Rules for supported interactions use that model to produce forces, equations, and answer checks. Each rule specifies the conditions under which it applies. If a numerical result needs a missing input, name it and show the symbolic relationships that still hold. If the givens cannot determine a target, explain why. The editor can depict more combinations than the helper can solve step by step. Label the analysis available for each setup.

## From problem to workspace

1. **Inspect the setup.** Show a side-view scene with a choice of object or system, a coordinate frame, and the free-body diagram at the selected instant. Use one arrow per actual force in the AP-style diagram. When an equation uses a component, show its projection on the scene or in a separate overlay. Include an optional force-prediction prompt before revealing the diagram. [College Board guidance on free-body diagrams](https://apcentral.collegeboard.org/media/pdf/ap-physics-c-mechanics-course-and-exam-description.pdf?course=ap-physics-c-mechanics&lang=en#page=161)
2. **Compare moments.** Start with one still diagram. When a problem involves several moments, let students select labeled views such as **Release**, **At 4.0 m**, or **During compression**. Each view stays on screen while they compare the forces and equations that apply. A static graph or motion map can show a trend when the rules establish it. Use a schematic view if the givens leave an exact position undetermined.
3. **Solve independently.** Keep the setup, diagram, and student's work visible while they use the quantities and equations below. Let them check an answer without revealing the expected value.
4. **Reveal calculated values.** Keep calculated answers and any readout that directly reveals them hidden by default. **Show calculated values** adds the available values to the selected diagram or graph when the student wants to check their work.

## Quantities and equations

- **Quantities.** List given values, requested targets, and every unknown introduced by the supported model. Show units, direction or sign, and the relevant object and phase. Mark which unknowns are intermediate and which can stay symbolic.
- **Equation bank.** Generate the applicable relationships for this setup and let students filter by object, phase, or unknown. Include force and torque balances, definitions, initial and boundary conditions, conservation laws when their conditions hold, and derivatives or integrals when the motion calls for them. Show each law alongside its equation for this problem, with the conditions that make it valid. Distinguish independent equations from rearrangements so students can see which constraints they still need.
- **Scratchpad.** Let students pin equations, identify which unknown they want to eliminate, and write or rearrange symbolic steps. Clicking a term highlights its force, direction, graph, or given value. Check equivalent answers using the selected coordinate convention, compatible units, and reasonable rounding. Brief feedback can point to a sign, unit, or missing condition while keeping the answer hidden.

## Worked solution

Add an optional walkthrough beside or below the workspace. Scrolling through the steps, or using Previous and Next, selects a step and highlights the matching object, diagram arrow, graph segment, or equation term. At each step, show one reasoning move and why it applies. For example, highlight the forces along an incline, write the force equation, isolate acceleration, then connect it to the change in velocity and position. Students can go back through the derivation or select the matching still diagram when a step refers to a specific event.

Offer a hint first, then let the student reveal as much of the derivation as they want. Keep their scratchpad visible and preserve it when the walkthrough opens or closes. Reveal the final answer at the last step. Where the setup supports multiple methods, show an alternate route and what each method can determine. Support keyboard navigation and make highlights readable through labels and outlines.

## First problem to build

> A 2.0 kg block starts from rest on a frictionless 30° incline. It slides 4.0 m along the ramp. Find its acceleration, speed after 4.0 m, and elapsed time. Use `g = 9.8 m/s²`.

In the editor, place a block on a ramp, enter `30°`, `2.0 kg`, and `0 m/s`, and add a marker `4.0 m` down the slope. Select acceleration, speed at the marker, and elapsed time to the marker. Students can inspect the block at **Release** and **At 4.0 m**, with gravity and the normal force in both diagrams. The calculated-values view and the final walkthrough step give elapsed time about `1.28 s`, downhill acceleration `4.9 m/s²`, and speed about `6.26 m/s`.

With the downhill axis positive, the walkthrough derives `a = g sin θ`, integrates `dv/dt = a` and `ds/dt = v` from the initial conditions, and evaluates the result at `s = 4.0 m`. Offer the energy equation as an alternate route to final speed. Use full precision internally and round for display and feedback.

## Build order

1. **Build the parts editor and static diagram view.** Start with a body, surface, applied force, and event marker. Use these to build and verify the frictionless ramp and a block pulled horizontally across a level frictionless surface. Verify that the same parts and connection rules work in both setups.
2. **Add the solving tools.** Build the quantity list, equation bank, scratchpad, answer check, and walkthrough for the supported targets. Start with numerical answers with units and expected symbolic forms.
3. **Test new combinations.** Add a spring that can be attached or contacted. Build a block that reaches an uncompressed spring and compare **Before contact** with **During compression**. Verify that the spring force is zero at first touch and appears as compression begins. Then extend coverage to ropes, pulleys, and rotation.

Pasted text or a photo could later prefill the editor. Students would review the same parts and values before inspecting the diagrams.

## First release checks

- A first-time student can assemble a block and ramp with the labeled controls, add a target, and find the free-body diagram. They can edit values again and keep their scratchpad.
- Editing a given refreshes the diagrams, equations, and walkthrough together. Missing inputs are flagged only for the results that require them.
- A student can inspect both still views of the incline without seeing the calculated elapsed time, speed, or acceleration. **Show calculated values** reveals the available numerical readouts.
- The incline and level-surface examples reproduce the expected values. Force directions, graph slopes, and event times agree with the equations. Changing the sign convention changes signed quantities while preserving the physical interpretation.
- A symbolic answer, a correctly rounded numeric answer, and an answer in compatible units pass. A wrong sign, incompatible units, and a problem missing required information each produce relevant feedback.
- A student can find the targets, choose equations, and submit an answer without opening the walkthrough. If they open it, they can scroll backward and forward without losing their scratchpad or changing the selected diagram unexpectedly.
- The editor, diagrams, moment selector, and walkthrough work on a narrow screen and with a keyboard.
